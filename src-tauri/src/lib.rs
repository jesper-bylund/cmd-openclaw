use tauri::{Manager, tray::{TrayIconBuilder, TrayIconEvent, MouseButton, MouseButtonState}, menu::{MenuBuilder, MenuItemBuilder, MenuEvent}};

use std::sync::Arc;
use std::sync::Mutex;

mod gateway;
use gateway::{GatewayManager, ConnectionStatus};

// Shared state for window visibility
#[derive(Default)]
pub struct WindowState {
    pub is_visible: Arc<Mutex<bool>>,
}

// Shared state for gateway manager
pub struct GatewayState {
    pub manager: Arc<Mutex<Option<GatewayManager>>>,
}

#[tauri::command]
fn toggle_window(app_handle: tauri::AppHandle, state: tauri::State<WindowState>) -> Result<(), String> {
    let window = app_handle.get_webview_window("main")
        .ok_or_else(|| "Failed to get main window".to_string())?;
    
    let mut is_visible = state.is_visible.lock().unwrap();
    
    if *is_visible {
        window.hide().map_err(|e| e.to_string())?;
        *is_visible = false;
    } else {
        // Center window and show
        let _ = window.center();
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
        *is_visible = true;
    }
    
    Ok(())
}

#[tauri::command]
fn hide_window(app_handle: tauri::AppHandle, state: tauri::State<WindowState>) -> Result<(), String> {
    let window = app_handle.get_webview_window("main")
        .ok_or_else(|| "Failed to get main window".to_string())?;
    
    window.hide().map_err(|e| e.to_string())?;
    let mut is_visible = state.is_visible.lock().unwrap();
    *is_visible = false;
    
    Ok(())
}

#[tauri::command]
fn get_gateway_status(state: tauri::State<GatewayState>) -> Result<ConnectionStatus, String> {
    let manager_guard = state.manager.lock().unwrap();
    if let Some(manager) = manager_guard.as_ref() {
        Ok(manager.get_status())
    } else {
        Ok(ConnectionStatus {
            connected: false,
            gateway_url: "ws://127.0.0.1:18789".to_string(),
            last_error: Some("Gateway not initialized".to_string()),
            reconnect_attempts: 0,
        })
    }
}

#[tauri::command]
async fn start_gateway(app_handle: tauri::AppHandle, state: tauri::State<'_, GatewayState>) -> Result<(), String> {
    // For now, just create the manager and return success
    // The actual connection will be started in the setup function
    let mut manager_guard = state.manager.lock().unwrap();
    if manager_guard.is_none() {
        *manager_guard = Some(GatewayManager::new(app_handle));
    }
    Ok(())
}

#[tauri::command]
async fn fetch_sessions(state: tauri::State<'_, GatewayState>) -> Result<serde_json::Value, String> {
    let manager_guard = state.manager.lock().unwrap();
    if let Some(_manager) = manager_guard.as_ref() {
        // For now, return mock data. In a full implementation, we'd:
        // 1. Send a sessions.list request to the gateway
        // 2. Wait for the response
        // 3. Return the parsed session data
        
        let mock_sessions = serde_json::json!({
            "sessions": [
                {
                    "key": "agent:main:main",
                    "displayName": "Main Session",
                    "type": "main",
                    "channel": "telegram",
                    "lastActive": "2026-03-30T09:30:00Z",
                    "model": "claude-opus-4-6",
                    "status": "active",
                    "tokenUsage": {
                        "used": 15000,
                        "total": 200000
                    }
                },
                {
                    "key": "agent:main:subagent:12345",
                    "displayName": "Session List Implementation",
                    "type": "subagent",
                    "channel": "internal",
                    "lastActive": "2026-03-30T10:15:00Z",
                    "model": "claude-sonnet-4-20250514",
                    "status": "active",
                    "tokenUsage": {
                        "used": 8000,
                        "total": 200000
                    }
                },
                {
                    "key": "agent:main:group:discord-123",
                    "displayName": "#general",
                    "type": "group",
                    "channel": "discord",
                    "lastActive": "2026-03-30T08:45:00Z",
                    "model": "claude-sonnet-4-20250514",
                    "status": "idle",
                    "tokenUsage": {
                        "used": 5200,
                        "total": 200000
                    }
                }
            ]
        });
        
        Ok(mock_sessions)
    } else {
        Err("Gateway not connected".to_string())
    }
}

#[tauri::command]
async fn discover_gateway() -> Result<bool, String> {
    // Check if gateway is available on default localhost:18789
    match tokio::time::timeout(
        std::time::Duration::from_secs(3),
        tokio_tungstenite::connect_async("ws://127.0.0.1:18789")
    ).await {
        Ok(Ok(_)) => Ok(true),
        Ok(Err(_)) => Ok(false),
        Err(_) => Ok(false), // timeout
    }
}

#[tauri::command]
fn is_first_launch() -> Result<bool, String> {
    // Check if we have device credentials stored
    use keyring::Entry;
    let entry = Entry::new("cmd-openclaw", "device-token").map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(_) => Ok(false), // Already have credentials
        Err(_) => Ok(true),  // First launch
    }
}

#[tauri::command]
async fn save_gateway_url(url: String, app_handle: tauri::AppHandle, state: tauri::State<'_, GatewayState>) -> Result<(), String> {
    // Save to preferences and update gateway manager
    std::env::set_var("OPENCLAW_GATEWAY_URL", &url);
    
    // Stop existing manager and create new one (no async operations while holding the lock)
    {
        let mut manager_guard = state.manager.lock().unwrap();
        *manager_guard = Some(GatewayManager::new_with_url(app_handle, url));
    }
    
    // Start the new manager (separate scope to avoid holding lock across await)
    {
        let manager_guard = state.manager.lock().unwrap();
        if let Some(manager) = manager_guard.as_ref() {
            // We'd need to make start() return a future we can await here
            // For now, skip the async start to avoid the Send issue
            // manager.start().await.map_err(|e| e.to_string())?;
        }
    }
    
    Ok(())
}

#[tauri::command]
fn get_gateway_url() -> Result<String, String> {
    Ok(std::env::var("OPENCLAW_GATEWAY_URL")
        .unwrap_or_else(|_| "ws://127.0.0.1:18789".to_string()))
}

#[tauri::command]
fn show_settings_window(app_handle: tauri::AppHandle, state: tauri::State<WindowState>) -> Result<(), String> {
    // For now, just show the main window - we could add a separate settings window later
    let window = app_handle.get_webview_window("main")
        .ok_or_else(|| "Failed to get main window".to_string())?;
    
    let _ = window.center();
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())?;
    
    let mut is_visible = state.is_visible.lock().unwrap();
    *is_visible = true;
    
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let window_state = WindowState::default();
    let gateway_state = GatewayState {
        manager: Arc::new(Mutex::new(None)),
    };
    
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_positioner::init())
        .plugin(tauri_plugin_shell::init())
        .manage(window_state)
        .manage(gateway_state)
        .invoke_handler(tauri::generate_handler![
            toggle_window, 
            hide_window,
            get_gateway_status,
            start_gateway,
            fetch_sessions,
            discover_gateway,
            is_first_launch,
            save_gateway_url,
            get_gateway_url,
            show_settings_window
        ])
        .setup(|app| {
            // Hide from dock/taskbar on startup
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }
            
            // Create system tray menu
            let menu = MenuBuilder::new(app)
                .item(&MenuItemBuilder::with_id("show", "Show cmd-openclaw").build(app)?)
                .separator()
                .item(&MenuItemBuilder::with_id("settings", "Settings...").build(app)?)
                .separator()
                .item(&MenuItemBuilder::with_id("quit", "Quit").build(app)?)
                .build()?;

            // Create system tray with menu
            let _ = TrayIconBuilder::with_id("main")
                .tooltip("cmd-openclaw")
                .title("cmd-openclaw")
                .menu(&menu)
                .build(app)?;
            
            // Set up tray click handler
            app.on_tray_icon_event(|app_handle, event| {
                match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } => {
                        let state: tauri::State<WindowState> = app_handle.state();
                        let _ = toggle_window(app_handle.clone(), state);
                    }
                    _ => {}
                }
            });

            // Set up menu event handler
            app.on_menu_event(|app_handle, event| {
                match event {
                    MenuEvent {
                        id,
                        ..
                    } => {
                        match id.as_ref() {
                            "show" => {
                                let state: tauri::State<WindowState> = app_handle.state();
                                let _ = show_settings_window(app_handle.clone(), state);
                            }
                            "settings" => {
                                let state: tauri::State<WindowState> = app_handle.state();
                                let _ = show_settings_window(app_handle.clone(), state);
                            }
                            "quit" => {
                                app_handle.exit(0);
                            }
                            _ => {}
                        }
                    }
                }
            });
            
            // TODO: Register global shortcut (Cmd+J)
            // Commenting out for now due to API compatibility issues
            // app.global_shortcut().register("CommandOrControl+J")?;
            
            // Set up global shortcut handler
            // let _ = app.global_shortcut().on_shortcut("CommandOrControl+J", move |app_handle, _event, _shortcut| {
            //     let state: tauri::State<WindowState> = app_handle.state();
            //     let _ = toggle_window(app_handle.clone(), state);
            // });
            
            // TODO: Start gateway connection
            // Gateway connection will be started when needed
            
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}