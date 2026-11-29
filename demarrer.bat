@echo off
rem Demarrage rapide du simulateur d'ecrans sous Windows.
rem   demarrer.bat                      demande le dossier de la page a tester
rem   demarrer.bat "C:\Sites\mon-site"  sert ce dossier sur le port 8080
rem   demarrer.bat "C:\Sites\mon-site" 8081
rem   demarrer.bat https://exemple.be   relaie un site en ligne
rem On peut aussi glisser un dossier sur ce fichier.
rem Texte sans accents : l'affichage ne depend pas de la page de codes du terminal.
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :sans_node

set "CIBLE=%~1"
if not defined CIBLE set /p "CIBLE=Dossier de la page a tester [Entree = dossier du simulateur] : "
if not defined CIBLE set "CIBLE=."
rem Un chemin colle avec ses guillemets : on les retire.
set "CIBLE=%CIBLE:"=%"

set "PORT=%~2"
if not defined PORT set "PORT=8080"

if /i "%CIBLE:~0,4%"=="http" goto :lancer
if not exist "%CIBLE%\" goto :sans_dossier

:lancer
echo.
echo  Simulateur d'ecrans
echo  -------------------
echo  Adresse a saisir dans le simulateur, suivie du nom de la page :
echo.
echo      http://localhost:%PORT%/
echo.
echo  Laissez cette fenetre ouverte. Ctrl+C pour arreter le serveur.
echo.
start "" "%~dp0index.html"
node banc\servir.js "%CIBLE%" %PORT%
echo.
pause
exit /b

:sans_node
echo Node.js est introuvable. Installez-le depuis https://nodejs.org puis relancez ce fichier.
pause
exit /b 1

:sans_dossier
echo Dossier introuvable : %CIBLE%
pause
exit /b 1
