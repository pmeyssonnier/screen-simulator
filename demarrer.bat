@echo off
rem Demarrage rapide du simulateur d'ecrans sous Windows.
rem   demarrer.bat                          pose la question
rem   demarrer.bat "C:\Sites\mon-site"      sert ce dossier sur le port 8080
rem   demarrer.bat "C:\Sites\mon-site" 8081
rem   demarrer.bat https://exemple.be       relaie un site en ligne
rem   demarrer.bat exemple.be               idem, https:// est ajoute
rem On peut aussi glisser un dossier sur ce fichier.
rem Texte sans accents : l'affichage ne depend pas de la page de codes du terminal.
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :sans_node

set "CIBLE=%~1"
if defined CIBLE goto :cible_connue
echo.
echo  Que voulez-vous afficher dans le simulateur ?
echo    - un dossier de votre PC :  C:\Sites\mon-site
echo    - un site en ligne :        https://exemple.be
echo    - Entree seule :            le dossier du simulateur
echo.
set /p "CIBLE=Dossier ou site : "
:cible_connue
if not defined CIBLE set "CIBLE=."
rem Un chemin colle avec ses guillemets : on les retire.
set "CIBLE=%CIBLE:"=%"

set "PORT=%~2"
if not defined PORT set "PORT=8080"

if /i "%CIBLE:~0,7%"=="http://" goto :site
if /i "%CIBLE:~0,8%"=="https://" goto :site
if exist "%CIBLE%\" goto :dossier
rem Ni dossier ni adresse complete : un nom de site sans https:// (un point, ni \ ni :) ?
if not "%CIBLE:\=%"=="%CIBLE%" goto :sans_dossier
if not "%CIBLE::=%"=="%CIBLE%" goto :sans_dossier
if "%CIBLE:.=%"=="%CIBLE%" goto :sans_dossier
set "CIBLE=https://%CIBLE%"

:site
echo.
echo  Simulateur d'ecrans - relais du site %CIBLE%
echo  ------------------------------------------------------------
echo  Adresse a saisir dans le simulateur, telle quelle, sans rien ajouter :
echo.
echo      http://localhost:%PORT%/
echo.
echo  Laissez la case "Relais local" decochee : le relais tourne deja ici.
goto :lancer

:dossier
echo.
echo  Simulateur d'ecrans - dossier %CIBLE%
echo  ------------------------------------------------------------
echo  Adresse a saisir dans le simulateur : http://localhost:%PORT%/ suivi du nom
echo  du fichier. Pages trouvees dans ce dossier :
echo.
for %%F in ("%CIBLE%\*.html") do echo      http://localhost:%PORT%/%%~nxF
goto :lancer

:lancer
echo.
echo  Laissez cette fenetre ouverte. Ctrl+C pour arreter le serveur.
echo.
start "" "%~dp0index.html"
node banc\servir.js "%CIBLE%" %PORT%
if errorlevel 1 goto :arret_anormal
echo.
pause
exit /b

:arret_anormal
echo.
echo  Le serveur s'est arrete. Si le message ci-dessus indique que le port est
echo  deja utilise, fermez l'autre fenetre du serveur ou choisissez un autre port :
echo      demarrer.bat "%CIBLE%" 8081
echo.
pause
exit /b 1

:sans_node
echo Node.js est introuvable. Installez-le depuis https://nodejs.org puis relancez ce fichier.
pause
exit /b 1

:sans_dossier
echo.
echo  Introuvable : %CIBLE%
echo  Indiquez un dossier existant, ou l'adresse complete d'un site : https://exemple.be
echo.
pause
exit /b 1
