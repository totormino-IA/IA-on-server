@echo off
setlocal
cd /d "%~dp0"
echo === Desinstallation complete de Jarvis ===
choice /c ON /m "Fermer et desinstaller Jarvis"
if errorlevel 2 exit /b 0
taskkill /im jarvis.exe /f >nul 2>nul
timeout /t 2 /nobreak >nul

set "UN="
for %%H in (HKCU HKLM) do for /f "tokens=2,*" %%A in ('reg query "%%H\Software\Microsoft\Windows\CurrentVersion\Uninstall\Jarvis" /v UninstallString 2^>nul ^| find "UninstallString"') do set "UN=%%B"
set "DIR=%LOCALAPPDATA%\Jarvis"
if not defined UN goto restes
for %%F in (%UN%) do set "DIR=%%~dpF"
if "%DIR:~-1%"=="\" set "DIR=%DIR:~0,-1%"
rem _?= oblige le script a attendre la fin du desinstalleur
start "" /wait %UN% _?=%DIR%
if exist "%DIR%\jarvis.exe" goto annule

:restes
del /f /q "%DIR%\jarvis.exe" "%DIR%\uninstall.exe" >nul 2>nul
rmdir "%DIR%" >nul 2>nul

choice /c ON /m "Supprimer aussi les reglages et la session (conversations en ligne conservees)"
if errorlevel 2 goto compil
rmdir /s /q "%LOCALAPPDATA%\app.jarvis.local" >nul 2>nul
rmdir /s /q "%APPDATA%\app.jarvis.local" >nul 2>nul

:compil
if not exist "src-tauri\target" goto fin
choice /c ON /m "Supprimer aussi les fichiers compiles du projet, dont jarvis.exe et le setup"
if errorlevel 2 goto fin
rmdir /s /q "src-tauri\target"

:fin
echo Termine.
pause
exit /b 0

:annule
echo La desinstallation a ete annulee ou a echoue : rien d'autre n'est supprime.
pause
exit /b 1
