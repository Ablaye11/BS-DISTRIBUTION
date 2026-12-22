# Guide de Déploiement Production — BS ALVÉOLES DU SÉNÉGAL

## 1. Base de données PostgreSQL (Supabase ou Neon)
1. Créez un projet PostgreSQL gratuit sur **Supabase** ou **Neon**.
2. Copiez l'URL de connexion (`DATABASE_URL`).
3. *(Optionnel)* Exécutez `backend/schema.sql` dans l'éditeur SQL — le backend crée aussi automatiquement les tables et migre `backend/data/sync_store.json` au premier démarrage si la base est vide.

## 2. Backend Node.js / Express / Socket.io (Railway ou Render)
1. Déployez le dossier `backend/` (via `backend/Dockerfile` ou `npm run build && npm start`).
2. Configurez les variables d'environnement (voir `backend/.env.example`) :
   - `NODE_ENV=production`
   - `PORT=5000`
   - `DATABASE_URL=postgresql://...`
   - `JWT_SECRET=<chaîne aléatoire sécurisée>`
   - `CORS_ORIGIN=https://erp.bsalveoles.sn`
   - `REQUIRE_AUTH_FOR_SYNC=true`
3. Vérifiez `https://<votre-api>/api/health` → doit retourner `"status": "ok"` et `"storageMode": "postgres"`.

## 3. Frontend React / Vite (Vercel ou Netlify)
1. Importez le dépôt GitHub.
2. Variable d'environnement :
   - `VITE_SYNC_SERVER_URL=https://<votre-api>`
3. Build command : `npm run build`, Output directory : `dist`.

## 4. Comptes & Sécurité
- L'authentification passe désormais par `POST /api/auth/login` (JWT + `bcryptjs`).
- Les mots de passe ne sont plus jamais renvoyés au frontend ni diffusés par WebSocket.
- `/api/sync/state` et `/api/sync/push` exigent un header `Authorization: Bearer <token>`.
- Le mode hors-ligne PWA reste disponible : les saisies faites sans connexion sont mises en file d'attente et synchronisées dès le retour du réseau.

