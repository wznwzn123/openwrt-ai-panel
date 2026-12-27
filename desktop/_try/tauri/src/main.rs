#![windows_subsystem = "windows"]
use tauri::{tray::TrayIconBuilder, webview::WebviewBuilder, LogicalPosition as P, LogicalSize as S, Manager, WebviewUrl, window::WindowBuilder};
// one：只有第一页；two：先放 site 再放第一页；late：两个都放，过 1 秒再藏 site
fn main() {
    let mode = std::env::args().nth(1).unwrap_or("two".into());
    tauri::Builder::default().setup(move |app| {
        let w = WindowBuilder::new(app, "main").title("TryTauri").inner_size(1000.0, 680.0).center().build()?;
        let home = || WebviewBuilder::new("home", WebviewUrl::App("index.html".into())).auto_resize();
        let site = || WebviewBuilder::new("site", WebviewUrl::External("about:blank".parse().unwrap())).auto_resize();
        let (p, s) = (P::new(0.0, 0.0), S::new(1000.0, 680.0));
        match mode.as_str() {
            "one" => { w.add_child(home(), p, s)?; }
            "two" => { let x = w.add_child(site(), p, s)?; x.hide()?; w.add_child(home(), p, s)?; }
            _ => { w.add_child(home(), p, s)?; w.add_child(site(), p, s)?; let h = app.handle().clone();
                std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_secs(1)); let _ = h.get_webview("site").unwrap().hide(); }); }
        }
        TrayIconBuilder::new().icon(app.default_window_icon().unwrap().clone()).tooltip("TryTauri").build(app)?;
        Ok(())
    }).run(tauri::generate_context!()).expect("run");
}
