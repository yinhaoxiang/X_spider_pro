// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod folder_migration;
mod network;

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
          network::network_fetch,
          network::network_get_system_proxy_url,
          folder_migration::plan_directory_migration,
          folder_migration::execute_directory_migration,
          folder_migration::cancel_directory_migration,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
