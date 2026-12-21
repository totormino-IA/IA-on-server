// Jarvis : coquille native (Tauri) + statistiques réelles de l'appareil lues en Rust (sysinfo).
// Ce fichier sert le PC (Windows/macOS/Linux) et le mobile (Android) ; le mode barre et l'icône de notification n'existent que sur PC.
use serde::Serialize;
use std::{collections::HashMap, sync::Mutex, time::Instant};
use sysinfo::{Disks, Networks, ProcessesToUpdate, System};
#[cfg(desktop)]
use tauri::menu::{MenuBuilder, MenuItemBuilder};
#[cfg(desktop)]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
#[cfg(desktop)]
use tauri::{AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder, WindowEvent};

struct State { sys: System, nets: Networks, disks: Disks, last: Instant, prev_tx: u64, prev_rx: u64 }

#[derive(Serialize)]
struct Stats {
    cpu: f32, cores: usize,
    ram_used: u64, ram_total: u64, ram_pct: f64,
    swap_used: u64, swap_total: u64, swap_pct: f64,
    disk_used: u64, disk_total: u64, disk_pct: f64,
    up: f64, down: f64, uptime: u64, top: Vec<(String, u64)>,
}

fn pct(a: u64, b: u64) -> f64 { if b == 0 { 0.0 } else { a as f64 * 100.0 / b as f64 } }

#[tauri::command]
fn stats(st: tauri::State<Mutex<State>>) -> Stats {
    let mut s = st.lock().unwrap();
    let dt = s.last.elapsed().as_secs_f64().max(0.001);
    s.last = Instant::now();
    s.sys.refresh_cpu_usage();
    s.sys.refresh_memory();
    s.sys.refresh_processes(ProcessesToUpdate::All, true);
    s.nets.refresh(true);
    let (mut tx, mut rx) = (0u64, 0u64);
    for (_, n) in s.nets.iter() { tx += n.transmitted(); rx += n.received(); }
    s.disks.refresh(true); let disks = &s.disks;
    let dtot: u64 = disks.iter().map(|d| d.total_space()).sum();
    let dfree: u64 = disks.iter().map(|d| d.available_space()).sum();
    let mut per: HashMap<String, u64> = HashMap::new();
    for p in s.sys.processes().values() {
        *per.entry(p.name().to_string_lossy().into_owned()).or_insert(0) += p.memory();
    }
    let mut top: Vec<_> = per.into_iter().collect();
    top.sort_by(|a, b| b.1.cmp(&a.1));
    top.truncate(3);
    let up = (tx.saturating_sub(s.prev_tx)) as f64 / dt;
    let down = (rx.saturating_sub(s.prev_rx)) as f64 / dt;
    s.prev_tx = tx;
    s.prev_rx = rx;
    Stats {
        cpu: s.sys.global_cpu_usage(), cores: s.sys.cpus().len(),
        ram_used: s.sys.used_memory(), ram_total: s.sys.total_memory(), ram_pct: pct(s.sys.used_memory(), s.sys.total_memory()),
        swap_used: s.sys.used_swap(), swap_total: s.sys.total_swap(), swap_pct: pct(s.sys.used_swap(), s.sys.total_swap()),
        disk_used: dtot - dfree, disk_total: dtot, disk_pct: pct(dtot - dfree, dtot),
        up, down, uptime: System::uptime(), top,
    }
}

// Mode barre : fenêtre principale fermée ou réduite -> elle se cache et une petite barre apparaît en haut de l'écran.
// La barre (web/bar.html) écoute le micro ; la fenêtre principale, cachée, reste le « cerveau » (chat, mémoire, chiffrement).
#[cfg(desktop)]
fn bar_mode(app: &AppHandle, on: bool) {
    let (Some(main), Some(bar)) = (app.get_webview_window("main"), app.get_webview_window("bar")) else { return };
    if on {
        let _ = main.hide();
        if let (Ok(Some(m)), Ok(sz)) = (bar.primary_monitor(), bar.outer_size()) {
            let x = m.position().x + (m.size().width as i32 - sz.width as i32) / 2;
            let y = m.position().y + (8.0 * m.scale_factor()) as i32;
            let _ = bar.set_position(PhysicalPosition::new(x, y));
        }
        let _ = bar.show();
        let _ = bar.set_always_on_top(true);
    } else {
        let _ = bar.hide();
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
    }
    let _ = main.eval(&format!("window.__fromBar&&window.__fromBar({{t:'{}'}})", if on { "on" } else { "off" }));
    let _ = bar.eval(&format!("window.__barOn&&window.__barOn({})", on));
}

// Relais entre les deux fenêtres : le message est du JSON validé, transmis à une fonction globale de l'autre fenêtre.
#[cfg(desktop)]
fn relay(app: &AppHandle, label: &str, func: &str, msg: &str) {
    if serde_json::from_str::<serde_json::Value>(msg).is_err() { return; }
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.eval(&format!("window.{func}&&window.{func}({msg})"));
    }
}
#[cfg(desktop)] #[tauri::command] fn to_bar(app: AppHandle, msg: String) { relay(&app, "bar", "__fromMain", &msg); }
#[cfg(desktop)] #[tauri::command] fn to_main(app: AppHandle, msg: String) { relay(&app, "main", "__fromBar", &msg); }
#[cfg(desktop)] #[tauri::command] fn show_main(app: AppHandle) { bar_mode(&app, false); }
// Mobile : pas de barre ; ces commandes existent pour que le code web (app.js) puisse les appeler sans erreur.
#[cfg(mobile)] #[tauri::command] fn to_bar(_msg: String) {}
#[cfg(mobile)] #[tauri::command] fn to_main(_msg: String) {}
#[cfg(mobile)] #[tauri::command] fn show_main() {}

// Capture d'écran : PC uniquement. L'accord est demandé ICI, par une fenêtre native : aucun script web ne peut le contourner.
// Renvoie None si refusé, sinon l'écran sous la souris en JPEG base64 (rien n'est écrit sur le disque).
#[cfg(any(windows, target_os = "macos"))]
#[tauri::command]
async fn capture_screen(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use base64::Engine;
    use tauri::Manager;
    let e = |x: &dyn std::fmt::Display| x.to_string();
    let pos = app.cursor_position().map_err(|x| e(&x))?;   // lu avant le clic sur la fenêtre d'accord
    let main = app.get_webview_window("main").ok_or("fenêtre introuvable")?;
    let bar = app.get_webview_window("bar").ok_or("barre introuvable")?;
    let main_on = main.is_visible().unwrap_or(false) && !main.is_minimized().unwrap_or(false);
    let bar_on = bar.is_visible().unwrap_or(false);
    let answer = rfd::MessageDialog::new()
        .set_title("Jarvis : capture d'écran")
        .set_description("Puis-je prendre une capture de ton écran ?\n\nL'image sera envoyée à Google Gemini pour être analysée. Ferme ou masque d'abord tout ce qui est privé.")
        .set_buttons(rfd::MessageButtons::YesNo)
        .set_parent(if bar_on { &bar } else { &main })
        .show();
    if answer != rfd::MessageDialogResult::Yes { return Ok(None); }
    // Jarvis se masque le temps de la photo pour ne pas cacher ton travail
    if main_on { let _ = main.hide(); }
    if bar_on { let _ = bar.hide(); }
    std::thread::sleep(std::time::Duration::from_millis(500));
    let shot = xcap::Monitor::from_point(pos.x as i32, pos.y as i32).and_then(|m| m.capture_image());
    if main_on { let _ = main.show(); }
    if bar_on { let _ = bar.show(); }
    let mut img = xcap::image::DynamicImage::ImageRgba8(shot.map_err(|x| e(&x))?);
    if img.width() > 1920 || img.height() > 1920 { img = img.resize(1920, 1920, xcap::image::imageops::FilterType::Triangle); }
    let mut jpg = Vec::new();
    xcap::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpg, 80)
        .encode_image(&img.to_rgb8()).map_err(|x| e(&x))?;
    Ok(Some(base64::engine::general_purpose::STANDARD.encode(jpg)))
}
#[cfg(not(any(windows, target_os = "macos")))]
#[tauri::command]
fn capture_screen() -> Result<Option<String>, String> { Err("capture d'écran non disponible sur cet appareil".into()) }

// Fenêtre « barre », icône de notification et menu : PC uniquement.
#[cfg(desktop)]
fn setup_desktop(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    WebviewWindowBuilder::new(app, "bar", WebviewUrl::App("bar.html".into()))
        .title("Jarvis barre").inner_size(640.0, 64.0).decorations(false).transparent(true).shadow(false)
        .always_on_top(true).skip_taskbar(true).resizable(false).visible(false).focused(false)
        .build()?;
    let open = MenuItemBuilder::with_id("open", "Ouvrir Jarvis").build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Quitter").build(app)?;
    let menu = MenuBuilder::new(app).items(&[&open, &quit]).build()?;
    let mut tray = TrayIconBuilder::new().menu(&menu).tooltip("Jarvis")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => bar_mode(app, false),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                bar_mode(tray.app_handle(), false);
            }
        });
    if let Some(icon) = app.default_window_icon() { tray = tray.icon(icon.clone()); }
    tray.build(app)?;
    Ok(())
}

#[cfg(desktop)]
fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    if window.label() != "main" { return; }
    match event {
        WindowEvent::CloseRequested { api, .. } => { api.prevent_close(); bar_mode(window.app_handle(), true); }
        WindowEvent::Resized(_) => { if window.is_minimized().unwrap_or(false) { bar_mode(window.app_handle(), true); } }
        _ => {}
    }
}


#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut sys = System::new();
    sys.refresh_cpu_usage();
    let builder = tauri::Builder::default()
        .manage(Mutex::new(State { sys, nets: Networks::new_with_refreshed_list(), disks: Disks::new_with_refreshed_list(), last: Instant::now(), prev_tx: 0, prev_rx: 0 }))
        .invoke_handler(tauri::generate_handler![stats, to_bar, to_main, show_main, capture_screen])
        .setup(|app| {
            #[cfg(desktop)]
            setup_desktop(app)?;
            #[cfg(mobile)]
            let _ = app;
            Ok(())
        });
    #[cfg(desktop)]
    let builder = builder.on_window_event(on_window_event);
    builder
        .run(tauri::generate_context!())
        .expect("erreur au lancement de Jarvis");
}
