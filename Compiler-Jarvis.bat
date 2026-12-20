@echo off
cd /d "%~dp0"
echo === Compilation de Jarvis ===

where cargo >nul 2>nul
if errorlevel 1 goto norust

cargo tauri --version >nul 2>nul
if errorlevel 1 goto installtauri
:aftertauri

if exist "src-tauri\icons\icon.ico" goto afteric
echo Creation des icones a partir de web\icon.svg ...
cargo tauri icon web\icon.svg
if errorlevel 1 goto fail
:afteric

echo Compilation en cours. La premiere fois, compte 10 a 25 minutes.
cargo tauri build
if errorlevel 1 goto fail

echo.
echo === Termine ===
echo Application : src-tauri\target\release\jarvis.exe
echo Installateurs : src-tauri\target\release\bundle
start "" "src-tauri\target\release"
pause
exit /b 0

:installtauri
echo Installation de l'outil Tauri. Une seule fois, compte 5 a 10 minutes.
cargo install tauri-cli --version "^2" --locked
if errorlevel 1 goto fail
goto aftertauri

:norust
echo ERREUR : Rust n'est pas installe ou pas reconnu.
echo Installe-le depuis https://rustup.rs, redemarre le PC, puis relance ce fichier.
pause
exit /b 1

:fail
echo.
echo ERREUR : copie le message ci-dessus pour demander de l'aide.
pause
exit /b 1
