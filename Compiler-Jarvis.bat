@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Compilation de Jarvis ===
where cargo >nul 2>nul
if errorlevel 1 (
  echo ERREUR : Rust n'est pas installe. Installe-le depuis https://rustup.rs puis relance ce fichier.
  pause
  exit /b 1
)
cargo tauri --version >nul 2>nul
if errorlevel 1 (
  echo Installation de l'outil Tauri (une seule fois, quelques minutes)...
  cargo install tauri-cli --version "^2" --locked
  if errorlevel 1 ( echo ERREUR pendant l'installation de l'outil Tauri. & pause & exit /b 1 )
)
if not exist "src-tauri\icons\icon.ico" (
  echo Creation des icones a partir de web\icon.svg...
  cargo tauri icon web\icon.svg
  if errorlevel 1 ( echo ERREUR pendant la creation des icones. & pause & exit /b 1 )
)
echo Compilation (la premiere fois, compte 10 a 20 minutes)...
cargo tauri build
if errorlevel 1 ( echo ERREUR pendant la compilation, copie le message ci-dessus. & pause & exit /b 1 )
echo.
echo === Termine ===
echo Application : src-tauri\target\release\jarvis.exe
echo Installateurs : src-tauri\target\release\bundle
start "" "src-tauri\target\release"
pause
