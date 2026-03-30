use anyhow::{anyhow, Result};
use base64::{engine::general_purpose, Engine as _};
use ed25519_dalek::{Signer, SigningKey, VerifyingKey};
use futures_util::{SinkExt, StreamExt};
use keyring::Entry;
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::sync::broadcast;
use tokio::time::sleep;
use tokio_tungstenite::{connect_async, tungstenite::Message};
use url::Url;

const KEYCHAIN_SERVICE: &str = "cmd-openclaw";
const KEYCHAIN_ACCOUNT: &str = "device-token";
const DEVICE_KEY_ACCOUNT: &str = "device-key";
const DEFAULT_GATEWAY_URL: &str = "ws://127.0.0.1:18789";
const MAX_RECONNECT_DELAY: u64 = 30; // seconds

#[derive(Debug, Clone, Serialize)]
pub struct ConnectionStatus {
    pub connected: bool,
    pub gateway_url: String,
    pub last_error: Option<String>,
    pub reconnect_attempts: u32,
}

#[derive(Debug, Deserialize)]
struct ConnectChallenge {
    nonce: String,
    ts: u64,
}

#[derive(Debug, Deserialize)]
struct ChallengeEvent {
    r#type: String,
    event: String,
    payload: ConnectChallenge,
}

#[derive(Debug, Deserialize)]
struct HelloOkResponse {
    r#type: String,
    protocol: u32,
    policy: Value,
    auth: Option<DeviceAuth>,
}

#[derive(Debug, Deserialize)]
struct DeviceAuth {
    #[serde(rename = "deviceToken")]
    device_token: String,
    role: String,
    scopes: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct ConnectResponse {
    r#type: String,
    id: String,
    ok: bool,
    payload: Option<HelloOkResponse>,
    error: Option<Value>,
}

pub struct GatewayManager {
    app_handle: AppHandle,
    gateway_url: String,
    status: Arc<Mutex<ConnectionStatus>>,
    device_key: Option<SigningKey>,
    device_token: Arc<Mutex<Option<String>>>,
    tx_shutdown: Option<broadcast::Sender<()>>,
}

impl GatewayManager {
    pub fn new(app_handle: AppHandle) -> Self {
        let gateway_url = std::env::var("OPENCLAW_GATEWAY_URL")
            .unwrap_or_else(|_| DEFAULT_GATEWAY_URL.to_string());

        let status = ConnectionStatus {
            connected: false,
            gateway_url: gateway_url.clone(),
            last_error: None,
            reconnect_attempts: 0,
        };

        Self {
            app_handle,
            gateway_url,
            status: Arc::new(Mutex::new(status)),
            device_key: None,
            device_token: Arc::new(Mutex::new(None)),
            tx_shutdown: None,
        }
    }

    pub fn new_with_url(app_handle: AppHandle, gateway_url: String) -> Self {
        let status = ConnectionStatus {
            connected: false,
            gateway_url: gateway_url.clone(),
            last_error: None,
            reconnect_attempts: 0,
        };

        Self {
            app_handle,
            gateway_url,
            status: Arc::new(Mutex::new(status)),
            device_key: None,
            device_token: Arc::new(Mutex::new(None)),
            tx_shutdown: None,
        }
    }

    pub async fn start(&mut self) -> Result<()> {
        tracing::info!("Starting gateway connection to {}", self.gateway_url);
        
        // Load or generate device key
        self.load_or_generate_device_key().await?;
        
        // Load cached device token
        self.load_device_token().await?;

        // Start connection with auto-reconnect
        let (tx_shutdown, rx_shutdown) = broadcast::channel(1);
        self.tx_shutdown = Some(tx_shutdown);
        
        self.spawn_connection_task(rx_shutdown).await;
        
        Ok(())
    }

    pub async fn stop(&mut self) {
        if let Some(tx) = &self.tx_shutdown {
            let _ = tx.send(());
        }
    }

    pub fn get_status(&self) -> ConnectionStatus {
        self.status.lock().unwrap().clone()
    }

    async fn load_or_generate_device_key(&mut self) -> Result<()> {
        let entry = Entry::new(KEYCHAIN_SERVICE, DEVICE_KEY_ACCOUNT)?;
        
        let signing_key = match entry.get_password() {
            Ok(key_hex) => {
                // Load existing key
                let key_bytes = hex::decode(key_hex)
                    .map_err(|_| anyhow!("Invalid device key in keychain"))?;
                if key_bytes.len() != 32 {
                    return Err(anyhow!("Invalid device key length"));
                }
                let mut key_array = [0u8; 32];
                key_array.copy_from_slice(&key_bytes);
                SigningKey::from_bytes(&key_array)
            }
            Err(_) => {
                // Generate new key
                let signing_key = SigningKey::generate(&mut OsRng);
                let key_hex = hex::encode(signing_key.to_bytes());
                entry.set_password(&key_hex)?;
                tracing::info!("Generated new device key");
                signing_key
            }
        };

        self.device_key = Some(signing_key);
        Ok(())
    }

    async fn load_device_token(&mut self) -> Result<()> {
        let entry = Entry::new(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT)?;
        if let Ok(token) = entry.get_password() {
            *self.device_token.lock().unwrap() = Some(token);
            tracing::info!("Loaded cached device token");
        }
        Ok(())
    }

    async fn save_device_token(&self, token: &str) -> Result<()> {
        let entry = Entry::new(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT)?;
        entry.set_password(token)?;
        *self.device_token.lock().unwrap() = Some(token.to_string());
        tracing::info!("Saved device token to keychain");
        Ok(())
    }

    async fn spawn_connection_task(&self, mut rx_shutdown: broadcast::Receiver<()>) {
        let status = self.status.clone();
        let app_handle = self.app_handle.clone();
        let gateway_url = self.gateway_url.clone();
        let device_key = self.device_key.clone();
        let device_token = self.device_token.clone();

        tokio::spawn(async move {
            let mut reconnect_attempts = 0u32;
            let mut backoff_delay = 1u64; // Start with 1 second

            loop {
                tokio::select! {
                    _ = rx_shutdown.recv() => {
                        tracing::info!("Gateway connection task shutting down");
                        break;
                    }
                    _ = async {
                        let current_token = device_token.lock().unwrap().clone();
                        match Self::connect_and_run(&gateway_url, &device_key, &current_token, &app_handle).await {
                            Ok(_) => {
                                // Successful connection ended (probably shutdown)
                                reconnect_attempts = 0;
                                backoff_delay = 1;
                                
                                // Update status
                                {
                                    let mut status_guard = status.lock().unwrap();
                                    status_guard.connected = false;
                                    status_guard.last_error = None;
                                    status_guard.reconnect_attempts = reconnect_attempts;
                                }
                                let _ = app_handle.emit("gateway-status", status.lock().unwrap().clone());
                            }
                            Err(e) => {
                                reconnect_attempts += 1;
                                let error_msg = e.to_string();
                                tracing::error!("Gateway connection failed (attempt {}): {}", reconnect_attempts, error_msg);
                                
                                // Update status
                                {
                                    let mut status_guard = status.lock().unwrap();
                                    status_guard.connected = false;
                                    status_guard.last_error = Some(error_msg);
                                    status_guard.reconnect_attempts = reconnect_attempts;
                                }
                                let _ = app_handle.emit("gateway-status", status.lock().unwrap().clone());
                                
                                // Exponential backoff
                                tracing::info!("Reconnecting in {} seconds...", backoff_delay);
                                sleep(Duration::from_secs(backoff_delay)).await;
                                backoff_delay = std::cmp::min(backoff_delay * 2, MAX_RECONNECT_DELAY);
                            }
                        }
                    } => {}
                }
            }
        });
    }

    async fn connect_and_run(
        gateway_url: &str,
        device_key: &Option<SigningKey>,
        device_token: &Option<String>,
        app_handle: &AppHandle,
    ) -> Result<()> {
        let url = Url::parse(gateway_url)?;
        
        tracing::info!("Connecting to gateway at {}", gateway_url);
        let (ws_stream, _) = connect_async(url.as_str()).await?;
        let (mut ws_sender, mut ws_receiver) = ws_stream.split();

        // Wait for connect.challenge
        let challenge_msg = ws_receiver
            .next()
            .await
            .ok_or_else(|| anyhow!("Connection closed before challenge"))??;

        let challenge_text = match challenge_msg {
            Message::Text(text) => text,
            _ => return Err(anyhow!("Expected text message for challenge")),
        };

        let challenge: ChallengeEvent = serde_json::from_str(&challenge_text)?;
        if challenge.event != "connect.challenge" {
            return Err(anyhow!("Expected connect.challenge event"));
        }

        // Generate device info and sign challenge
        let device_key = device_key.as_ref().ok_or_else(|| anyhow!("Device key not available"))?;
        let public_key = device_key.verifying_key();
        let device_id = Self::generate_device_id(&public_key);
        
        let now = SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis() as u64;
        let signature_payload = Self::create_signature_payload_v3(
            &device_id,
            &challenge.payload.nonce,
            device_token.as_deref().unwrap_or(""),
        );
        
        let signature = device_key.sign(signature_payload.as_bytes());

        // Send connect request
        let connect_request = json!({
            "type": "req",
            "id": "connect-1",
            "method": "connect",
            "params": {
                "minProtocol": 3,
                "maxProtocol": 3,
                "client": {
                    "id": "cmd-openclaw",
                    "version": "1.0.0",
                    "platform": "macos",
                    "mode": "operator"
                },
                "role": "operator",
                "scopes": ["operator.read", "operator.write"],
                "caps": [],
                "commands": [],
                "permissions": {},
                "auth": {
                    "token": device_token.as_deref().unwrap_or("")
                },
                "locale": "en-US",
                "userAgent": "cmd-openclaw/1.0.0",
                "device": {
                    "id": device_id,
                    "publicKey": general_purpose::STANDARD.encode(public_key.as_bytes()),
                    "signature": general_purpose::STANDARD.encode(signature.to_bytes()),
                    "signedAt": now,
                    "nonce": challenge.payload.nonce
                }
            }
        });

        ws_sender.send(Message::Text(connect_request.to_string())).await?;

        // Wait for response
        let response_msg = ws_receiver
            .next()
            .await
            .ok_or_else(|| anyhow!("Connection closed before response"))??;

        let response_text = match response_msg {
            Message::Text(text) => text,
            _ => return Err(anyhow!("Expected text message for response")),
        };

        let response: ConnectResponse = serde_json::from_str(&response_text)?;
        
        if !response.ok {
            return Err(anyhow!("Connect failed: {:?}", response.error));
        }

        tracing::info!("Successfully connected to gateway");

        // Update status to connected
        app_handle.emit("gateway-status", ConnectionStatus {
            connected: true,
            gateway_url: gateway_url.to_string(),
            last_error: None,
            reconnect_attempts: 0,
        })?;

        // Keep connection alive and handle incoming messages
        Self::handle_connection(ws_receiver, app_handle).await?;

        Ok(())
    }

    async fn handle_connection(
        mut ws_receiver: futures_util::stream::SplitStream<tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>>,
        app_handle: &AppHandle,
    ) -> Result<()> {
        while let Some(message) = ws_receiver.next().await {
            match message? {
                Message::Text(text) => {
                    // Parse and emit events to frontend
                    if let Ok(value) = serde_json::from_str::<Value>(&text) {
                        if let Some(event_type) = value.get("type").and_then(|t| t.as_str()) {
                            match event_type {
                                "event" => {
                                    if let Some(event) = value.get("event").and_then(|e| e.as_str()) {
                                        let _ = app_handle.emit(&format!("gateway-{}", event), value);
                                    }
                                }
                                "res" => {
                                    // Response to a request
                                    let _ = app_handle.emit("gateway-response", value);
                                }
                                _ => {}
                            }
                        }
                    }
                }
                Message::Close(_) => {
                    tracing::info!("Gateway connection closed");
                    break;
                }
                Message::Ping(_) => {
                    // Handle ping/pong automatically
                    tracing::debug!("Received ping");
                }
                _ => {}
            }
        }

        Ok(())
    }

    fn generate_device_id(public_key: &VerifyingKey) -> String {
        // Use first 8 bytes of public key as device fingerprint
        let bytes = &public_key.as_bytes()[..8];
        hex::encode(bytes)
    }

    fn create_signature_payload_v3(
        device_id: &str,
        nonce: &str,
        token: &str,
    ) -> String {
        format!(
            "v3:{}:cmd-openclaw:operator:[\"operator.read\",\"operator.write\"]:{}:{}:macos:desktop",
            device_id, token, nonce
        )
    }
}