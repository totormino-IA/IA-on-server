@echo off
cd /d "%~dp0"
echo === Compilation de Jarvis pour Android chez GitHub ===

where gh >nul 2>nul
if errorlevel 1 goto nogh

gh auth status >nul 2>nul
if errorlevel 1 goto login
:afterlogin

echo Lancement de la compilation...
gh workflow run build-android.yml
if errorlevel 1 goto nowf

timeout /t 10 /nobreak >nul
set RUNID=
for /f %%i in ('gh run list --workflow build-android.yml --limit 1 --json databaseId --jq ".[0].databaseId"') do set RUNID=%%i
if "%RUNID%"=="" goto norun

echo Compilation en cours. Compte 10 a 25 minutes la premiere fois. Numero : %RUNID%
gh run watch %RUNID% --exit-status
if errorlevel 1 goto buildfail

if exist "apk" rmdir /s /q "apk"
gh run download %RUNID% -n jarvis-android -D apk
if errorlevel 1 goto dlfail

echo.
echo === Termine ===
echo Application : apk\jarvis.apk
echo Envoie ce fichier sur ton telephone et ouvre-le pour l'installer.
start "" "apk"
pause
exit /b 0

:login
echo Connexion a GitHub necessaire. Suis les instructions.
gh auth login
if errorlevel 1 goto loginfail
goto afterlogin

:nogh
echo ERREUR : l'outil GitHub CLI n'est pas installe.
echo Installe-le depuis https://cli.github.com puis relance ce fichier.
echo Tu peux aussi lancer la compilation a la main sur GitHub : onglet Actions, Build Android APK, Run workflow.
pause
exit /b 1

:loginfail
echo ERREUR de connexion a GitHub.
pause
exit /b 1

:nowf
echo ERREUR : le fichier .github\workflows\build-android.yml doit etre pousse sur GitHub, sur la branche par defaut.
pause
exit /b 1

:norun
echo ERREUR : compilation introuvable.
pause
exit /b 1

:buildfail
echo ERREUR pendant la compilation : ouvre l'onglet Actions sur GitHub pour voir le detail.
pause
exit /b 1

:dlfail
echo ERREUR pendant le telechargement de l'APK.
pause
exit /b 1
