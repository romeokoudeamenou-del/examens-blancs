# Examens Blancs (application Java)

Application de bureau : notes, classements, statistiques, bulletins, documents, import/export Excel.
100 % Java 21 sans dépendance externe : serveur local intégré + interface web ouverte dans une fenêtre dédiée (Edge/Chrome).

## Obtenir l'installeur Windows (.exe)

`jpackage` ne sait créer un .exe que **depuis Windows**. Deux options :

1. **Sur un PC Windows** : installez un [JDK 21](https://adoptium.net) et [WiX 3.14](https://github.com/wixtoolset/wix3/releases), puis double-cliquez sur `build.bat`
   → `dist\Examens Blancs-1.0.0.exe` (installation sans droits administrateur, raccourci bureau + menu Démarrer).
   Sans WiX, `build.bat` produit une version portable (`dist\ExamensBlancs-portable.zip`).
2. **Sans rien installer** : poussez ce dossier sur GitHub, onglet *Actions* → « Installeur Windows » → *Run workflow*. L'installeur est téléchargeable dans les artefacts.

## Utilisation

- Au lancement : icône dans la zone de notification (Ouvrir / Dossier des données / Quitter) et fenêtre de l'application.
- Données : `%APPDATA%\ExamensBlancs\state.json`, sauvegardes dans `backups\` (au démarrage puis toutes les 30 min).
- Reprise de l'ancien site : Paramètres → « Charger un fichier de sauvegarde », avec le JSON téléchargé depuis l'ancienne version.
- Import : .xlsx et .csv (pas l'ancien .xls).

## Développement

```
./build.sh jar && java -jar build/input/examens-blancs.jar      # lance l'application
java -jar build/input/examens-blancs.jar --headless --port=8765  # serveur seul
```
Interface : `src/main/resources/web/`. Serveur : `src/main/java/app/examens/`.
