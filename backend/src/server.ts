import 'dotenv/config';
import express, { Request, Response } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { Server as SocketIOServer, Socket } from 'socket.io';
import cors from 'cors';
import {
  store,
  SyncMutation,
  sanitizeRecord,
  ALLOWED_TABLES
} from './db';
import {
  signAuthToken,
  verifyAuthToken,
  verifyUserPassword,
  hashPassword,
  requireAuth,
  safeUser
} from './auth';
import { seedInitialUsersIfEmpty } from './seed';

const app = express();
const server = http.createServer(app as any);
const PORT = Number(process.env.PORT || 5000);
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const REQUIRE_AUTH =
  process.env.REQUIRE_AUTH_FOR_SYNC === 'true' ||
  process.env.NODE_ENV === 'production';

// Configuration CORS
app.use(
  cors({
    origin: CORS_ORIGIN === '*' ? '*' : CORS_ORIGIN.split(',').map(s => s.trim()),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
  })
);
app.use((express as any).json({ limit: '50mb' }));

// Initialisation de Socket.io pour la synchronisation temps réel
const io = new SocketIOServer(server, {
  cors: {
    origin: CORS_ORIGIN === '*' ? '*' : CORS_ORIGIN.split(',').map(s => s.trim()),
    methods: ['GET', 'POST']
  },
  maxHttpBufferSize: 1e8
});

// Compteur des utilisateurs connectés en direct
let activeClientsCount = 0;

// Contrôle d'accès serveur (RBAC strict) sur les mutations synchronisées
const ADMIN_ROLES = new Set(['SUPER_ADMIN', 'DIRECTEUR_USINE']);

function canMutateTable(role: string | undefined, table: string, operation: string): { allowed: boolean; reason?: string } {
  if (!role) return { allowed: false, reason: 'Rôle utilisateur manquant.' };

  // Journal d'audit infalsifiable : aucune suppression autorisée
  if (table === 'auditLogs' && operation === 'DELETE') {
    return { allowed: false, reason: 'Le journal d\'audit est infalsifiable (suppression interdite).' };
  }

  // Table users (comptes & rôles) : strictement réservée à la Direction / Super Admin
  if (table === 'users' && !ADMIN_ROLES.has(role)) {
    return { allowed: false, reason: 'Accès refusé : seuls le Directeur d\'Usine et le Super Admin peuvent modifier les comptes et rôles.' };
  }

  // Auditeur / Contrôleur : lecture seule stricte (hors marquage de lecture des notifications)
  if (role === 'CONTROLEUR_AUDITEUR' && table !== 'notifications') {
    return { allowed: false, reason: 'Accès refusé : le profil Contrôleur / Auditeur est en lecture seule.' };
  }

  return { allowed: true };
}

// Hash automatique des mots de passe en clair lors d'une mutation `users`
async function prepareMutationForStorage(mutation: SyncMutation): Promise<SyncMutation> {
  if (mutation.table === 'users' && mutation.operation === 'PUT' && mutation.data?.password) {
    const pwd = String(mutation.data.password);
    if (!pwd.startsWith('$2')) {
      const hashed = await hashPassword(pwd);
      const { password, ...rest } = mutation.data;
      return {
        ...mutation,
        data: { ...rest, passwordHash: hashed }
      };
    }
  }
  return mutation;
}

function sanitizeMutationForBroadcast(mutation: SyncMutation): SyncMutation {
  if (mutation.table !== 'users') return mutation;
  if (mutation.operation === 'PUT' && mutation.data) {
    return { ...mutation, data: sanitizeRecord('users', mutation.data) };
  }
  if (mutation.operation === 'BULK_PUT' && Array.isArray(mutation.data)) {
    return {
      ...mutation,
      data: mutation.data.map((u: any) => sanitizeRecord('users', u))
    };
  }
  return mutation;
}

// Authentification JWT lors du handshake Socket.io
io.use((socket, next) => {
  const token = (socket.handshake.auth as any)?.token as string | undefined;
  if (token) {
    const payload = verifyAuthToken(token);
    if (payload) {
      socket.data.authUser = payload;
      return next();
    }
    if (REQUIRE_AUTH) {
      return next(new Error('Token JWT invalide ou expiré.'));
    }
  } else if (REQUIRE_AUTH) {
    return next(new Error('Authentification JWT requise pour la synchronisation.'));
  }
  return next();
});

io.on('connection', (socket: Socket) => {
  activeClientsCount++;
  const authLabel = socket.data.authUser
    ? `${socket.data.authUser.name} (${socket.data.authUser.role})`
    : 'non-authentifié (mode local)';
  console.log(`🔌 [WebSocket] Client connecté: ${socket.id} — ${authLabel} (Actifs: ${activeClientsCount})`);

  socket.emit('sync:welcome', {
    serverTime: Date.now(),
    clientId: socket.id,
    activeClientsCount,
    tablesCount: store.getTablesCount(),
    storageMode: store.mode
  });

  io.emit('sync:clients_count', { count: activeClientsCount });

  // 1. Demande d'état complet (jamais de mots de passe / hashes envoyés)
  socket.on('sync:pull_all', (ackCallback?: (response: any) => void) => {
    const payload = {
      serverTime: Date.now(),
      data: store.getAll(true),
      storageMode: store.mode
    };
    if (typeof ackCallback === 'function') {
      ackCallback(payload);
    } else {
      socket.emit('sync:all_data', payload);
    }
  });

  // 2. Mutation unitaire temps réel
  socket.on('sync:push_mutation', async (mutation: SyncMutation, ackCallback?: (res: any) => void) => {
    try {
      if (!mutation || !mutation.table || !ALLOWED_TABLES.has(mutation.table)) {
        if (typeof ackCallback === 'function') {
          ackCallback({ status: 'ERROR', error: 'Table non autorisée ou mutation invalide.' });
        }
        return;
      }

      const authUser = socket.data.authUser;
      const perm = canMutateTable(authUser?.role, mutation.table, mutation.operation);
      if (!perm.allowed) {
        console.warn(`🚫 [RBAC] Mutation bloquée sur ${mutation.table} (${mutation.operation}) pour ${authUser?.role || 'inconnu'}`);
        if (typeof ackCallback === 'function') {
          ackCallback({ status: 'ERROR', error: perm.reason });
        }
        return;
      }

      const prepared = await prepareMutationForStorage({
        ...mutation,
        userNom: mutation.userNom || authUser?.name,
        userRole: mutation.userRole || authUser?.role
      });

      await store.applyMutation(prepared);

      // Diffusion instantanée aux autres appareils (sans secrets)
      socket.broadcast.emit('sync:broadcast_mutation', sanitizeMutationForBroadcast(prepared));

      if (typeof ackCallback === 'function') {
        ackCallback({ status: 'OK', mutationId: mutation.id });
      }
    } catch (err: any) {
      console.error('❌ [Sync Server] Erreur mutation:', err);
      if (typeof ackCallback === 'function') {
        ackCallback({ status: 'ERROR', error: err?.message });
      }
    }
  });

  // 3. Lot de mutations (retour de connexion offline)
  socket.on('sync:batch_push', async (mutations: SyncMutation[], ackCallback?: (res: any) => void) => {
    try {
      if (!Array.isArray(mutations)) return;

      const authUser = socket.data.authUser;
      const sanitizedBatch: SyncMutation[] = [];

      for (const mut of mutations) {
        if (!mut || !mut.table || !ALLOWED_TABLES.has(mut.table)) continue;
        const perm = canMutateTable(authUser?.role, mut.table, mut.operation);
        if (!perm.allowed) {
          console.warn(`🚫 [RBAC] Batch mutation bloquée sur ${mut.table} (${mut.operation}) pour ${authUser?.role || 'inconnu'}`);
          continue;
        }
        const prepared = await prepareMutationForStorage({
          ...mut,
          userNom: mut.userNom || authUser?.name,
          userRole: mut.userRole || authUser?.role
        });
        await store.applyMutation(prepared);
        sanitizedBatch.push(sanitizeMutationForBroadcast(prepared));
      }

      socket.broadcast.emit('sync:broadcast_batch', sanitizedBatch);

      if (typeof ackCallback === 'function') {
        ackCallback({ status: 'OK', processedCount: sanitizedBatch.length });
      }
    } catch (err: any) {
      console.error('❌ [Sync Server] Erreur batch push:', err);
      if (typeof ackCallback === 'function') {
        ackCallback({ status: 'ERROR', error: err?.message });
      }
    }
  });

  socket.on('disconnect', () => {
    activeClientsCount = Math.max(0, activeClientsCount - 1);
    console.log(`🔌 [WebSocket] Client déconnecté: ${socket.id} (Actifs: ${activeClientsCount})`);
    io.emit('sync:clients_count', { count: activeClientsCount });
  });
});

// ─── Routes REST ──────────────────────────────────────────────────────────────

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'BS ALVÉOLES Cloud Sync Server',
    storageMode: store.mode,
    authRequired: REQUIRE_AUTH,
    activeClientsCount,
    tablesCount: store.getTablesCount(),
    serverTime: new Date().toISOString()
  });
});

// Authentification réelle côté serveur (JWT + bcrypt)
app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const identifiant = String(req.body?.identifiant || req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!identifiant || !password) {
      return res.status(400).json({ error: 'Veuillez renseigner votre identifiant et votre mot de passe.' });
    }

    const usersMap = store.getTable('users');
    const usersList = Object.values(usersMap);

    const matchedUser: any = usersList.find((u: any) =>
      u &&
      (String(u.email || '').toLowerCase() === identifiant ||
        String(u.name || '').toLowerCase() === identifiant ||
        String(u.role || '').toLowerCase() === identifiant ||
        String(u.email || '').split('@')[0].toLowerCase() === identifiant)
    );

    if (!matchedUser) {
      return res.status(401).json({ error: 'Identifiant ou email introuvable dans le système usine.' });
    }

    if (matchedUser.actif === false) {
      return res.status(403).json({ error: "Ce compte collaborateur est suspendu. Veuillez contacter la direction d'usine." });
    }

    const valid = await verifyUserPassword(matchedUser, password);
    if (!valid) {
      return res.status(401).json({ error: 'Mot de passe incorrect.' });
    }

    // Migration transparente : hasher automatiquement si encore en clair
    const updatedUser = {
      ...matchedUser,
      dernierAcces: new Date().toISOString().split('T')[0]
    };
    if (!updatedUser.passwordHash && updatedUser.password && !String(updatedUser.password).startsWith('$2')) {
      updatedUser.passwordHash = await hashPassword(String(updatedUser.password));
      delete updatedUser.password;
    }

    await store.applyMutation({
      id: `login-access-${Date.now()}`,
      table: 'users',
      operation: 'PUT',
      data: updatedUser,
      timestamp: Date.now(),
      clientId: 'server-auth',
      userNom: updatedUser.name,
      userRole: updatedUser.role
    });

    const token = signAuthToken(updatedUser);
    return res.json({
      token,
      user: safeUser(updatedUser),
      storageMode: store.mode
    });
  } catch (err: any) {
    console.error('❌ [Auth] Erreur login:', err);
    return res.status(500).json({ error: 'Erreur interne lors de la connexion.' });
  }
});

// Vérification de session courante
app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
  const payload = (req as any).authUser;
  const user = store.getTable('users')[payload.userId];
  if (!user) {
    return res.status(404).json({ error: 'Utilisateur introuvable.' });
  }
  return res.json({ user: safeUser(user) });
});

// État complet synchronisé (PROTÉGÉ par JWT, sans mots de passe)
app.get('/api/sync/state', requireAuth, (_req: Request, res: Response) => {
  res.json({
    serverTime: Date.now(),
    storageMode: store.mode,
    data: store.getAll(true)
  });
});

// Push REST de secours (PROTÉGÉ par JWT)
app.post('/api/sync/push', requireAuth, async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).authUser;
    const rawMutations: SyncMutation[] = Array.isArray(req.body?.mutations)
      ? req.body.mutations
      : req.body?.table
      ? [req.body]
      : [];

    let processed = 0;
    let rejected = 0;
    for (const mut of rawMutations) {
      if (!mut?.table || !ALLOWED_TABLES.has(mut.table)) continue;
      const perm = canMutateTable(authUser?.role, mut.table, mut.operation);
      if (!perm.allowed) {
        console.warn(`🚫 [RBAC REST] Mutation bloquée sur ${mut.table} (${mut.operation}) pour ${authUser?.role || 'inconnu'}`);
        rejected++;
        continue;
      }
      const prepared = await prepareMutationForStorage({
        ...mut,
        userNom: mut.userNom || authUser?.name,
        userRole: mut.userRole || authUser?.role
      });
      await store.applyMutation(prepared);
      io.emit('sync:broadcast_mutation', sanitizeMutationForBroadcast(prepared));
      processed++;
    }

    return res.json({ status: 'OK', processedCount: processed, rejectedCount: rejected });
  } catch (err: any) {
    console.error('❌ [Sync REST] Erreur push:', err);
    return res.status(500).json({ error: err?.message || 'Erreur lors de la synchronisation.' });
  }
});

// Purge des données fictives/démo en production (SUPER_ADMIN ou DIRECTEUR_USINE uniquement)
const KEEP_TABLES_ON_CLEAN = new Set([
  'users',
  'factorySettings',
  'alveoleProducts',
  'rawMaterials',
  'intrantSuppliers'
]);

app.post('/api/admin/clean-demo', requireAuth, async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).authUser;
    if (authUser?.role !== 'SUPER_ADMIN' && authUser?.role !== 'DIRECTEUR_USINE') {
      return res.status(403).json({ error: 'Accès réservé au Super Admin ou au Directeur d\'Usine.' });
    }

    const all = store.getAll(false);
    let deletedCount = 0;
    const clearedTables: string[] = [];

    for (const [table, rows] of Object.entries(all)) {
      if (KEEP_TABLES_ON_CLEAN.has(table) || !rows) continue;
      const ids = Object.keys(rows);
      if (ids.length === 0) continue;
      for (const recordId of ids) {
        await store.applyMutation({
          id: `clean-${table}-${recordId}-${Date.now()}`,
          table,
          operation: 'DELETE',
          data: { id: recordId },
          timestamp: Date.now(),
          clientId: 'admin-clean',
          userNom: authUser?.name,
          userRole: authUser?.role
        });
        deletedCount++;
      }
      clearedTables.push(table);
    }

    io.emit('sync:force_reload', { reason: 'clean-demo', deletedCount });

    return res.json({
      status: 'OK',
      storageMode: store.mode,
      deletedCount,
      clearedTables,
      keptTables: Array.from(KEEP_TABLES_ON_CLEAN)
    });
  } catch (err: any) {
    console.error('❌ [Admin Clean] Erreur:', err);
    return res.status(500).json({ error: err?.message || 'Erreur lors du nettoyage.' });
  }
});

// ─── Service unifié : Frontend React/Vite buildé (SPA) ───────────────────────
const candidateDistPaths = [
  path.resolve(__dirname, '../public'),      // Image Docker unifiée
  path.resolve(__dirname, '../../dist')      // Exécution directe dans le repo
];
const frontendDistPath = candidateDistPaths.find(p => fs.existsSync(path.join(p, 'index.html')));

if (frontendDistPath) {
  app.use((express as any).static(frontendDistPath));
  app.get('*', (req: Request, res: Response, next: any) => {
    const reqUrl = (req as any).path || req.url || '';
    if (reqUrl.startsWith('/api') || reqUrl.startsWith('/socket.io')) {
      return next();
    }
    return (res as any).sendFile(path.join(frontendDistPath, 'index.html'));
  });
  console.log(`🌐 [Web] Frontend SPA servi depuis : ${frontendDistPath}`);
}

// Démarrage propre après initialisation de la base
async function bootstrap() {
  await store.init();
  await seedInitialUsersIfEmpty();
  server.listen(PORT, '0.0.0.0', () => {
    console.log('');
    console.log('╔══════════════════════════════════════════════════════════════════╗');
    console.log('║    BS ALVÉOLES DU SÉNÉGAL — SERVEUR BACKEND & SYNC TEMPS RÉEL   ║');
    console.log('╠══════════════════════════════════════════════════════════════════╣');
    console.log(`║  🚀 Serveur démarré sur http://0.0.0.0:${PORT}                      ║`);
    console.log(`║  💾 Stockage actif : ${store.mode.toUpperCase().padEnd(42)}║`);
    console.log(`║  🔐 Auth JWT stricte : ${(REQUIRE_AUTH ? 'ACTIVÉE' : 'MODE LOCAL DEV').padEnd(40)}║`);
    console.log('╚══════════════════════════════════════════════════════════════════╝');
    console.log('');
  });
}

bootstrap().catch(err => {
  console.error('❌ Impossible de démarrer le serveur :', err);
  process.exit(1);
});

process.on('SIGTERM', async () => {
  await store.close();
  process.exit(0);
});
