use tauri::{Manager, tray::{TrayIconBuilder, TrayIconEvent, MouseButton, MouseButtonState}};

use std::sync::Arc;
use std::sync::Mutex;

// Shared state for window visibility
#[derive(Default)]
pub struct WindowState {
    pub is_visible: Arc<Mutex<bool>>,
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let window_state = WindowState::default();
    
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_positioner::init())
        .plugin(tauri_plugin_shell::init())
        .manage(window_state)
        .invoke_handler(tauri::generate_handler![toggle_window, hide_window])
        .setup(|app| {
            // Hide from dock/taskbar on startup
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }
            
            // Create system tray
            let _ = TrayIconBuilder::with_id("main")
                .tooltip("cmd-openclaw")
                .title("cmd-openclaw")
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
            
            // TODO: Register global shortcut (Cmd+J)
            // Commenting out for now due to API compatibility issues
            // app.global_shortcut().register("CommandOrControl+J")?;
            
            // Set up global shortcut handler
            // let _ = app.global_shortcut().on_shortcut("CommandOrControl+J", move |app_handle, _event, _shortcut| {
            //     let state: tauri::State<WindowState> = app_handle.state();
            //     let _ = toggle_window(app_handle.clone(), state);
            // });
            
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}