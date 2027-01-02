// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod folder_migration;
mod network;
mod window_state;

#[tauri::command]
fn show_main_window(window: tauri::Window) {
    let _ = window.show();
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            window_state::setup_window_state(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
          network::network_fetch,
          network::network_get_system_proxy_url,
          folder_migration::plan_directory_migration,
          folder_migration::execute_directory_migration,
          folder_migration::cancel_directory_migration,
          show_main_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
