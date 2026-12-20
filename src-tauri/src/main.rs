// Jarvis : coquille native (Tauri) + statistiques réelles du PC lues en Rust (sysinfo).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde::Serialize;
use std::{collections::HashMap, sync::Mutex, time::Instant};
use sysinfo::{Disks, Networks, ProcessesToUpdate, System};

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
    s.disks.refresh_list(); let disks = &s.disks;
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

fn main() {
    let mut sys = System::new();
    sys.refresh_cpu_usage();
    tauri::Builder::default()
        .manage(Mutex::new(State { sys, nets: Networks::new_with_refreshed_list(), disks: Disks::new_with_refreshed_list(), last: Instant::now(), prev_tx: 0, prev_rx: 0 }))
        .invoke_handler(tauri::generate_handler![stats])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de Jarvis");
}
