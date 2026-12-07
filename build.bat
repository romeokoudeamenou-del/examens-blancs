@echo off
rem ==========================================================================
rem  Examens Blancs : construit l'application et l'installeur Windows (.exe)
rem  Prerequis : JDK 17 ou plus recent (https://adoptium.net) + WiX Toolset 3.x
rem              (WiX n'est necessaire que pour l'installeur ; sans lui, une
rem               version portable est produite a la place).
rem  Usage : build.bat            -> installeur .exe (ou version portable)
rem          build.bat msi        -> installeur .msi
rem          build.bat portable   -> dossier portable + zip, sans WiX
rem ==========================================================================
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set VERSION=1.5.0
set TYPE=%1
if "%TYPE%"=="" set TYPE=exe

where javac >nul 2>nul || (echo [ERREUR] JDK introuvable. Installez un JDK 17+ et relancez. & exit /b 1)
where jpackage >nul 2>nul || (echo [ERREUR] jpackage introuvable. Il fait partie du JDK 17+. & exit /b 1)

echo.
echo === 1/3 Compilation ===
if exist build rmdir /s /q build
mkdir build\classes build\input
dir /s /b src\main\java\*.java > build\sources.txt
javac -encoding UTF-8 -d build\classes @build\sources.txt || exit /b 1
xcopy /e /i /y /q src\main\resources\web build\classes\web >nul
jar --create --file build\input\examens-blancs.jar --main-class app.examens.Main -C build\classes . || exit /b 1

echo.
echo === 2/3 Packaging ===
if exist dist rmdir /s /q dist
mkdir dist

if /i "%TYPE%"=="portable" goto portable

rem Recherche de WiX 3.x (necessaire a jpackage pour .exe / .msi)
where candle.exe >nul 2>nul
if errorlevel 1 (
  for /d %%D in ("%ProgramFiles(x86)%\WiX Toolset v3*") do set "PATH=!PATH!;%%D\bin"
)
where candle.exe >nul 2>nul
if errorlevel 1 (
  echo [INFO] WiX Toolset 3.x introuvable : creation de la version portable a la place.
  echo        Pour l'installeur, installez WiX 3.14 : https://github.com/wixtoolset/wix3/releases
  goto portable
)

jpackage --type %TYPE% --name "Examens Blancs" --app-version %VERSION% ^
  --vendor "Examens Blancs" --description "Gestion des examens blancs : notes, classements, bulletins" ^
  --input build\input --main-jar examens-blancs.jar --main-class app.examens.Main ^
  --icon packaging\icon.ico --dest dist ^
  --add-modules java.desktop,java.xml,java.net.http,jdk.httpserver,java.logging ^
  --java-options "-Dfile.encoding=UTF-8" --java-options "-Xmx384m" ^
  --win-menu --win-menu-group "Examens Blancs" --win-shortcut --win-dir-chooser --win-per-user-install ^
  --win-upgrade-uuid 3f6c1d0e-8b52-4c7a-9d1e-5a2b7c4e9f10
if errorlevel 1 (
  echo [ERREUR] jpackage a echoue.
  exit /b 1
)
goto done

:portable
jpackage --type app-image --name "Examens Blancs" --app-version %VERSION% ^
  --input build\input --main-jar examens-blancs.jar --main-class app.examens.Main ^
  --icon packaging\icon.ico --dest dist ^
  --add-modules java.desktop,java.xml,java.net.http,jdk.httpserver,java.logging ^
  --java-options "-Dfile.encoding=UTF-8" --java-options "-Xmx384m" || exit /b 1
powershell -NoProfile -Command "Compress-Archive -Path 'dist\Examens Blancs' -DestinationPath 'dist\ExamensBlancs-portable.zip' -Force"

:done
echo.
echo === 3/3 Termine ===
dir /b dist
echo.
echo Le resultat se trouve dans le dossier "dist".
exit /b 0
