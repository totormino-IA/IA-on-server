// Point d'entrée PC. Tout le code est dans lib.rs (partagé avec l'application mobile).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
fn main() { jarvis_lib::run() }
