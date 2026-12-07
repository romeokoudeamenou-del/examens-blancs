# Serveur en ligne + application Android

Principe : **un seul serveur sur Internet** garde toutes les données. Les enseignants et l'administration s'y connectent avec leur **compte** (navigateur ou application Android), chacun avec ses **limites** (classes visibles, matières modifiables). Plus besoin que le PC de l'établissement soit allumé.

```
téléphones Android / navigateurs  ──HTTPS──▶  serveur en ligne (Examens Blancs + base de données)
```

## 1. Ce qu'il faut

- Un **serveur Linux** (VPS) : 1 processeur et 1 Go de mémoire suffisent pour quelques dizaines d'utilisateurs. Il existe des offres à quelques euros par mois chez les hébergeurs courants, et des offres gratuites sous conditions : **vérifiez les tarifs et les conditions** avant de choisir. Le serveur doit garder ses données sur un disque permanent.
- Un **nom de domaine** (ou un sous-domaine gratuit) qui pointe vers l'adresse IP du serveur, par exemple `notes.monecole.org`. Il est nécessaire pour avoir le HTTPS (cadenas), indispensable pour protéger les mots de passe et les notes.

## 2. Installer le serveur (une seule fois)

Sur le serveur (connexion SSH, Ubuntu 22.04 ou 24.04) :

1. Installer Docker : `curl -fsSL https://get.docker.com | sh`
2. Récupérer le projet dans un dossier `examens` (par exemple en le téléchargeant depuis GitHub : *Code → Download ZIP*, puis copie vers le serveur).
3. Dans ce dossier, copier le fichier d'exemple : `cp env.example .env` puis le modifier (`nano .env`) :
   - `EB_DOMAIN` : votre nom de domaine ;
   - `EB_ADMIN_USER` et `EB_ADMIN_PASSWORD` : le premier administrateur (mot de passe de **8 caractères minimum**).
4. Autoriser seulement les ports utiles : `ufw allow 22 && ufw allow 80 && ufw allow 443 && ufw enable`
5. Démarrer : `docker compose up -d --build`
6. Ouvrir `https://votre-domaine` dans un navigateur : l'écran de connexion apparaît (le certificat HTTPS est obtenu automatiquement, cela peut prendre une minute).

## 3. Créer les comptes

Connectez-vous avec l'administrateur, puis **Paramètres → Réseau et comptes** :

- créez un compte par personne ;
- choisissez le rôle : *Administrateur*, *Saisie des notes* ou *Lecture seule* ;
- cochez les **classes** et les **matières** autorisées (rien de coché = tout). Un enseignant de Français en 3e A ne verra que la 3e A et ne pourra modifier que le Français.

## 4. Fabriquer l'application Android (APK)

1. Sur GitHub : *Actions → APK Android → Run workflow*, en saisissant dans la case **l'adresse de votre serveur** (ex. `notes.monecole.org`). Elle sera intégrée à l'application : les utilisateurs n'auront rien à saisir. (Sans adresse, l'application la demandera au premier lancement.)
2. Téléchargez `Examens_Blancs.apk` dans les résultats du workflow, puis envoyez-le aux enseignants (messagerie, clé USB…).
3. Sur chaque téléphone : autoriser l'installation depuis cette source, installer, ouvrir, se connecter avec son compte.

## 5. Sauvegardes et mises à jour

- Le serveur fait des **sauvegardes automatiques** (au démarrage et toutes les 30 minutes). Elles sont sur le même disque : faites aussi une **copie hors du serveur** régulièrement : `docker compose cp app:/data ./sauvegarde-$(date +%F)` puis téléchargez ce dossier ; ou, dans l'application, *Paramètres → Sauvegardes → Télécharger (JSON)*. Beaucoup d'hébergeurs proposent aussi des « instantanés » du serveur.
- Mise à jour : remplacer les fichiers du projet puis `docker compose up -d --build`. Les données sont conservées (elles sont dans un volume Docker).
- Journal d'erreurs : `docker compose exec app cat /data/app.log`.

## 6. Sécurité : l'essentiel

- Ne jamais ouvrir le serveur en HTTP simple : gardez Caddy (HTTPS) devant l'application.
- Ne partagez pas le fichier `.env` ni le dépôt GitHub s'il contient vos mots de passe : gardez-le **privé**.
- Un mot de passe par personne, 8 caractères minimum. Après 5 essais ratés, la connexion est bloquée une minute.
- Les notes des élèves sont des données personnelles : choisissez un hébergeur de confiance et limitez les comptes administrateur.

## 7. À savoir

- L'application en ligne demande une connexion Internet : sans réseau, elle affiche un message et propose de réessayer.
- Deux personnes qui modifient la même fiche en même temps : la dernière modification est gardée (avertissement affiché). Si elles modifient des élèves ou des matières différents, tout est fusionné automatiquement.
- L'installation Windows (`.exe`) reste utilisable seule sur un PC, ou en réseau local.
