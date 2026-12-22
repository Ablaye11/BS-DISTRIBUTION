# Guide de Déploiement Production (Railway — Tout-en-un)

Ce dépôt est configuré pour tourner comme **un seul service unifié** sur **Railway** :
- Frontend React/Vite (`dist/`)
- Backend Node.js / Express + Socket.io (WebSocket temps réel)
- Base de données **PostgreSQL**
- Authentification **JWT + bcrypt**

---

## Étape 1 : Pousser le code sur GitHub
```bash
cd /Users/mac/Documents/BS-DISTRIBUTION
git push origin main
```

## Étape 2 : Créer le projet sur Railway
1. Connectez-vous sur **https://railway.app** (avec votre compte GitHub).
2. Cliquez sur **New Project → Deploy from GitHub repo** et sélectionnez `BS-DISTRIBUTION`.
3. Railway détecte automatiquement [railway.json](railway.json) et [Dockerfile](Dockerfile) à la racine.

## Étape 3 : Ajouter PostgreSQL dans le même projet
1. Dans le projet Railway, cliquez sur **+ New → Database → PostgreSQL**.
2. Attendez quelques secondes que la base passe en statut **Active**.

## Étape 4 : Configurer les variables d'environnement du service Web
Dans votre service `BS-DISTRIBUTION` → onglet **Variables**, ajoutez :
```env
NODE_ENV=production
REQUIRE_AUTH_FOR_SYNC=true
JWT_SECRET=<générer-une-longue-chaîne-aléatoire-unique>
DATABASE_URL=${{Postgres.DATABASE_URL}}
```
*(Optionnel : Railway définit automatiquement `PORT`.)*

Au premier démarrage sur une base PostgreSQL vierge :
- Le backend crée automatiquement les tables (`erp_records`, `sync_events`).
- Il crée automatiquement les **10 comptes utilisateurs initiaux** avec mots de passe hashés en **bcrypt**.

## Étape 5 : Générer l'URL publique et vérifier
1. Onglet **Settings → Networking → Generate Domain**.
2. Ouvrez `https://<votre-url>.up.railway.app/api/health`.
3. Vérifiez que la réponse contient :
   ```json
   { "status": "ok", "storageMode": "postgres", "authRequired": true }
   ```
4. Ouvrez `https://<votre-url>.up.railway.app/` → connectez-vous avec `admin@bsalveoles.sn` ou `directeur@bsalveoles.sn`.

## Étape 6 : Connecter le nom de domaine personnalisé (ex. `erp.bsalveoles.sn`)
1. Sur Railway → **Settings → Networking → Custom Domain** → saisissez `erp.bsalveoles.sn`.
2. Copiez l'enregistrement **CNAME** affiché par Railway.
3. Ajoutez cet enregistrement **CNAME** dans la zone DNS de votre registrar.
4. Railway active automatiquement le certificat **HTTPS (SSL)** gratuit.

## Sécurité post-déploiement (Recommandé avant remise client)
- Changez les mots de passe des comptes initiaux depuis le module **Collaborateurs** (ou supprimez les comptes de test).
- Ne partagez jamais la variable `JWT_SECRET` ni `DATABASE_URL`.
