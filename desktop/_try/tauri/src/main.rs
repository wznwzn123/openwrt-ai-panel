#![windows_subsystem = "windows"]
use tauri::{tray::TrayIconBuilder, webview::WebviewBuilder, LogicalPosition, LogicalSize, WebviewUrl, window::WindowBuilder};
fn main() {
    tauri::Builder::default().setup(|app| {
        let w = WindowBuilder::new(app, "main").title("TryTauri").inner_size(1100.0, 760.0).center().build()?;
        w.add_child(WebviewBuilder::new("home", WebviewUrl::App("index.html".into())).auto_resize(), LogicalPosition::new(0.0, 0.0), LogicalSize::new(1100.0, 760.0))?;
        let s = w.add_child(WebviewBuilder::new("site", WebviewUrl::External("about:blank".parse().unwrap())).auto_resize(), LogicalPosition::new(0.0, 0.0), LogicalSize::new(1100.0, 760.0))?;
        s.hide()?;
        TrayIconBuilder::new().icon(app.default_window_icon().unwrap().clone()).tooltip("TryTauri").build(app)?;
        Ok(())
    }).run(tauri::generate_context!()).expect("run");
}
