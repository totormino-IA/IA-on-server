@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Compilation de Jarvis pour Android (chez GitHub) ===
where gh >nul 2>nul
if errorlevel 1 (
  echo ERREUR : l'outil GitHub CLI n'est pas installe. Installe-le depuis https://cli.github.com puis relance ce fichier.
  echo Tu peux aussi lancer la compilation a la main : GitHub, onglet Actions, "Build Android APK", Run workflow.
  pause
  exit /b 1
)
gh auth status >nul 2>nul
if errorlevel 1 (
  echo Connexion a GitHub necessaire : suis les instructions.
  gh auth login
  if errorlevel 1 ( echo ERREUR de connexion. & pause & exit /b 1 )
)
echo Lancement de la compilation...
gh workflow run build-android.yml
if errorlevel 1 ( echo ERREUR : le fichier .github\workflows\build-android.yml doit etre pousse sur GitHub (branche par defaut). & pause & exit /b 1 )
timeout /t 10 /nobreak >nul
set RUNID=
for /f %%i in ('gh run list --workflow build-android.yml --limit 1 --json databaseId --jq ".[0].databaseId"') do set RUNID=%%i
if "%RUNID%"=="" ( echo ERREUR : compilation introuvable. & pause & exit /b 1 )
echo Compilation en cours (10 a 25 minutes la premiere fois). Numero : %RUNID%
gh run watch %RUNID% --exit-status
if errorlevel 1 ( echo ERREUR pendant la compilation : ouvre l'onglet Actions sur GitHub pour voir le detail. & pause & exit /b 1 )
if exist "apk" rmdir /s /q "apk"
gh run download %RUNID% -n jarvis-android -D apk
if errorlevel 1 ( echo ERREUR pendant le telechargement. & pause & exit /b 1 )
echo.
echo === Termine ===
echo Application : apk\jarvis.apk
echo Envoie ce fichier sur ton telephone et ouvre-le pour l'installer.
start "" "apk"
pause
