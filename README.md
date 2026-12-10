# Examens Blancs (application Java)

Application de bureau : notes, classements, statistiques, bulletins, documents, import/export Excel.
100 % Java 21 sans dépendance externe : serveur local intégré + interface web ouverte dans une fenêtre dédiée (Edge/Chrome).

## Obtenir l'installeur Windows (.exe)

`jpackage` ne sait créer un .exe que **depuis Windows**. Deux options :

1. **Sur un PC Windows** : installez un [JDK 21](https://adoptium.net) et [WiX 3.14](https://github.com/wixtoolset/wix3/releases), puis double-cliquez sur `build.bat`
   → `dist\Examens Blancs-1.4.0.exe` (installation sans droits administrateur, raccourci bureau + menu Démarrer).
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

## Nouveautés 1.2

- **PDF professionnels** : boutons « 📄 PDF » sur le classement de la classe, le classement général et les documents (admis, procès-verbal, relevé de notes). Bandeau en dégradé avec le logo, cartes de statistiques, podium, barres de moyenne, pastilles de mention, tableaux larges en paysage, pagination.
- **Mode réseau** (Paramètres → Réseau et comptes) : plusieurs ordinateurs de l'établissement travaillent sur les mêmes données hébergées sur un poste. Comptes avec rôles (administrateur, saisie, lecture seule), mots de passe hachés (PBKDF2), fusion automatique des modifications simultanées, mise à jour toutes les 8 secondes.

## Nouveautés 1.3

- **Limites de travail par compte** (Paramètres → Réseau et comptes) : pour chaque utilisateur, classes visibles et matières modifiables. Le serveur filtre ce que le compte lit et refuse toute écriture hors de ses droits (autre classe, autre matière, paramètres, examens, suppression d'élèves).
- **Application Android (APK)** : dossier `android/`. Le workflow `build-android.yml` assemble le projet Gradle à partir des fichiers `android-*.txt` et produit `Examens_Blancs.apk` (signé avec `examens.keystore`, ce qui permet les mises à jour par-dessus). L'application affiche le serveur du PC ; les données restent sur le PC. Les exports (PDF, Excel) sont enregistrés dans « Téléchargements ».

## Nouveautés 1.7 (1.7.2)

- **Années scolaires** (Paramètres) : « Clôturer l'année » archive une copie complète (élèves, notes, bulletins) et prépare l'année suivante avec les mêmes classes, matières et réglages ; les archives se consultent en lecture seule (bulletins, classements, documents) ; l'historique d'un élève retrouve ses moyennes et rangs dans toutes les années.
- À la clôture : statut Nouveau (réussite) / Ancien (échec) et passage automatique en classe supérieure selon l'ordre des classes (exceptions réglables).
- Numéro de version affiché à côté du titre.

## Nouveautés 1.6

- **Bulletin sur une seule page A4**, quel que soit le nombre de matières (réduction automatique à l'impression et dans le fichier HTML téléchargé).
- **Classements généraux** : cases à cocher pour choisir les classes de chaque classement (Paramètres).
- **Poids de chaque période** dans la moyenne annuelle et **décision de fin d'année** (seuils réglables), sur le classement annuel et sur le bulletin.
- **Import des matières par classe** : modèle téléchargeable, aperçu avant validation, colonne Titulaire facultative.
- **Signature du directeur** sur les PDF de classement.

## Nouveautés 1.5

- **Bulletin au format officiel** (en-tête à trois blocs, tableau par catégories avec « Moyenne des Matières … » et rang, notes d'interrogations/devoirs/composition, résultat, résultats de l'année, statistiques de la classe, cases Travail / Conduite / Assiduité / Régularité, signatures).
- Nouveaux champs dans *Paramètres* : devise, adresse/contacts, en-tête gauche et droit (séparés par `|`). Dans la fiche élève : sexe et statut (Nouveau/Ancien).
- Les cases du bulletin se cochent d'un clic ; elles sont enregistrées par élève et par examen.

- **Classement annuel** (onglet Documents) : par classe ou général, avec la moyenne et le rang de chaque trimestre/semestre, la moyenne annuelle (moyenne des périodes), le rang annuel et la décision. Export PDF, Excel, CSV et impression.
- **Charte professionnelle** bleu marine et or, avec un logo d'application fixe (il ne change plus avec le logo de l'établissement, qui reste utilisé sur les bulletins et les PDF).
- **Travail et conduite automatiques** : les cases du bulletin se cochent d'après la moyenne (seuils modifiables dans Paramètres) ; un clic permet de corriger.
- **Robustesse** : import des fichiers eSchool (tableau HTML enregistré en .xls), collage d'un tableau copié, réparation automatique des fichiers de données abîmés (lignes vides, champs manquants).
- **Classements généraux au choix** : définissez des groupes de classes (Paramètres) ; le classement général et le classement annuel général se font pour le groupe choisi.
- **Import des matières et coefficients par classe** (liste ou tableau, Excel/CSV), avec catégories et professeurs facultatifs.
- **Signatures importables** (directeur, titulaires, enseignants) apposées automatiquement sur les bulletins.

## Nouveautés 1.4

- **Serveur en ligne** : démarrage avec `--cloud` (ou `EB_CLOUD=1`). Connexion toujours exigée, premier administrateur créé depuis `EB_ADMIN_USER` / `EB_ADMIN_PASSWORD`, cookie `Secure` derrière HTTPS, en-têtes de sécurité (CSP, X-Frame-Options), mots de passe de 8 caractères minimum. Déploiement : `Dockerfile`, `docker-compose.yml`, `Caddyfile`, `env.example` — voir `GUIDE-SERVEUR-EN-LIGNE.md`.
- **APK** : l'adresse du serveur peut être intégrée à la fabrication (case du workflow ou fichier `server-url.txt`) ; une adresse de type nom de domaine utilise HTTPS automatiquement.
