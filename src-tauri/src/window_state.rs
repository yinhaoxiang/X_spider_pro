use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{App, Manager, PhysicalPosition, PhysicalSize, Window, WindowEvent};

const STATE_FILE: &str = "window_state.json";
const MIN_WIDTH: f64 = 800.0;
const MIN_HEIGHT: f64 = 600.0;

#[derive(Debug, Serialize, Deserialize)]
struct WindowState {
  width: u32,
  height: u32,
  x: Option<i32>,
  y: Option<i32>,
  maximized: bool,
}

fn state_path(app: &App) -> Option<PathBuf> {
  let dir = app.path_resolver().app_local_data_dir()?;
  fs::create_dir_all(&dir).ok()?;
  Some(dir.join(STATE_FILE))
}

fn read_state(path: &PathBuf) -> Option<WindowState> {
  let content = fs::read_to_string(path).ok()?;
  serde_json::from_str(&content).ok()
}

fn position_is_on_screen(window: &Window, x: i32, y: i32) -> bool {
  let monitors = window.available_monitors().unwrap_or_default();
  monitors.iter().any(|monitor| {
    let pos = monitor.position();
    let size = monitor.size();
    x >= pos.x
      && x < pos.x + size.width as i32
      && y >= pos.y
      && y < pos.y + size.height as i32
  })
}

fn save_state(window: &Window, path: &PathBuf) {
  let maximized = window.is_maximized().unwrap_or(false);
  let size = window.outer_size().ok();
  let position = window.outer_position().ok();

  let (width, height) = match size {
    Some(size) => (size.width, size.height),
    None => return,
  };

  let state = WindowState {
    width,
    height,
    x: position.map(|p| p.x),
    y: position.map(|p| p.y),
    maximized,
  };

  if let Ok(json) = serde_json::to_string_pretty(&state) {
    if let Err(err) = fs::write(path, json) {
      eprintln!("failed to save window state: {err}");
    }
  }
}

pub fn setup_window_state(app: &mut App) {
  let window = match app.get_window("main") {
    Some(window) => window,
    None => return,
  };

  let path = state_path(app);

  if let Some(ref state_path) = path {
    if let Some(state) = read_state(state_path) {
      if state.maximized {
        let _ = window.maximize();
      } else {
        let scale = window.scale_factor().unwrap_or(1.0);
        let min_width = (MIN_WIDTH * scale).round() as u32;
        let min_height = (MIN_HEIGHT * scale).round() as u32;
        let width = state.width.max(min_width);
        let height = state.height.max(min_height);

        if let (Some(x), Some(y)) = (state.x, state.y) {
          if position_is_on_screen(&window, x, y) {
            let _ = window.set_position(PhysicalPosition::new(x, y));
          }
        }
        let _ = window.set_size(PhysicalSize::new(width, height));
      }
    }
  }

  // 窗口交给前端在启动画面首帧后显示（appWindow.show），
  // 避免 WebView 加载期间出现白色闪屏；这里保留超时兜底防止窗口永不显示
  let show_window = window.clone();
  std::thread::spawn(move || {
    std::thread::sleep(std::time::Duration::from_secs(5));
    let _ = show_window.show();
  });

  if let Some(state_path) = path {
    let save_window = window.clone();
    window.on_window_event(move |event| {
      if matches!(event, WindowEvent::CloseRequested { .. }) {
        save_state(&save_window, &state_path);
      }
    });
  }
}
