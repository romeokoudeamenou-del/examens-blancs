#!/usr/bin/env bash
# Construit l'application (Linux / macOS) : jar exécutable + paquet jpackage.
# Usage : ./build.sh            -> jar + dossier application (app-image)
#         ./build.sh jar        -> jar seulement (java -jar build/input/examens-blancs.jar)
#         ./build.sh deb|rpm|dmg|pkg -> installeur natif de la plateforme
set -euo pipefail
cd "$(dirname "$0")"
VERSION=1.6.0
TYPE="${1:-app-image}"

rm -rf build dist
mkdir -p build/classes build/input dist
find src/main/java -name '*.java' > build/sources.txt
javac -encoding UTF-8 -d build/classes @build/sources.txt
cp -r src/main/resources/web build/classes/web
jar --create --file build/input/examens-blancs.jar --main-class app.examens.Main -C build/classes .
echo "Jar : build/input/examens-blancs.jar"
[ "$TYPE" = "jar" ] && exit 0

jpackage --type "$TYPE" --name "ExamensBlancs" --app-version "$VERSION" \
  --vendor "Examens Blancs" --description "Gestion des examens blancs" \
  --input build/input --main-jar examens-blancs.jar --main-class app.examens.Main \
  --icon packaging/icon.png --dest dist \
  --add-modules java.desktop,java.xml,java.net.http,jdk.httpserver,java.logging \
  --java-options "-Dfile.encoding=UTF-8" --java-options "-Xmx384m"
echo "Résultat dans dist/"
ls -1 dist
