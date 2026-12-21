@echo off
setlocal
echo === Desinstallation de Jarvis ===
set "UN="
for /f "tokens=2,*" %%A in ('reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Jarvis" /v UninstallString 2^>nul ^| find "UninstallString"') do set "UN=%%B"
if not defined UN for /f "tokens=2,*" %%A in ('reg query "HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall\Jarvis" /v UninstallString 2^>nul ^| find "UninstallString"') do set "UN=%%B"
if not defined UN goto absent

choice /c ON /m "Fermer et desinstaller Jarvis"
if errorlevel 2 exit /b 0
taskkill /im jarvis.exe /f >nul 2>nul
start "" /wait %UN%
echo Suis les instructions de la fenetre de desinstallation.
pause
exit /b 0

:absent
echo Jarvis n'est pas installe sur ce compte Windows.
pause
exit /b 1
