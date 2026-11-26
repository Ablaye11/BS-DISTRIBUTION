import express, { Request, Response } from 'express';
import http from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import cors from 'cors';
import fs from 'fs';
import path from 'path';

const app = express();
const server = http.createServer(app as any);
const PORT = process.env.PORT || 5000;

// Configuration CORS pour autoriser l'accès depuis n'importe quel appareil / domaine
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
}));
app.use((express as any).json({ limit: '50mb' }));

// Initialisation de Socket.io pour la synchronisation temps réel
const io = new SocketIOServer(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  maxHttpBufferSize: 1e8 // 100 Mo max pour synchroniser des pièces jointes ou fiches
});

// Emplacement du stockage persistant centralisé
const DATA_DIR = path.resolve(__dirname, '../data');
const STORE_FILE = path.join(DATA_DIR, 'sync_store.json');

// Interface des mutations temps réel
export interface SyncMutation {
  id: string;
  table: string;
  operation: 'PUT' | 'DELETE' | 'BULK_PUT';
  data: any;
  timestamp: number;
  clientId: string;
  userNom?: string;
  userRole?: string;
}

// État mémoire de la base de données centrale
let centralStore: Record<string, Record<string, any>> = {};

// Chargement du store depuis le disque au démarrage
function loadStoreFromDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      centralStore = JSON.parse(raw);
      console.log(`📦 [Sync Server] Données centrales chargées depuis ${STORE_FILE} (${Object.keys(centralStore).length} tables).`);
    } else {
      console.log(`ℹ️ [Sync Server] Aucune donnée existante, démarrage avec store vierge.`);
      centralStore = {};
    }
  } catch (err) {
    console.error(`❌ [Sync Server] Erreur lors du chargement de sync_store.json:`, err);
    centralStore = {};
  }
}

// Sauvegarde debouncée sur disque pour préserver les performances
let saveTimeout: NodeJS.Timeout | null = null;
function persistStoreToDisk() {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STORE_FILE, JSON.stringify(centralStore, null, 2), 'utf-8');
    } catch (err) {
      console.error(`❌ [Sync Server] Erreur lors de la sauvegarde sur disque:`, err);
    }
  }, 400);
}

loadStoreFromDisk();

// Compteur des utilisateurs connectés en direct
let activeClientsCount = 0;

io.on('connection', (socket: Socket) => {
  activeClientsCount++;
  console.log(`🔌 [WebSocket] Nouveau client connecté: ${socket.id} (Total actifs: ${activeClientsCount})`);

  // Informer le nouveau client
  socket.emit('sync:welcome', {
    serverTime: Date.now(),
    clientId: socket.id,
    activeClientsCount,
    tablesCount: Object.keys(centralStore).length
  });

  // Notifier tous les clients du nouveau nombre d'utilisateurs connectés
  io.emit('sync:clients_count', { count: activeClientsCount });

  // 1. Demande d'état complet (quand un appareil démarre ou se reconnecte)
  socket.on('sync:pull_all', (ackCallback?: (response: any) => void) => {
    const payload = {
      serverTime: Date.now(),
      data: centralStore
    };
    if (typeof ackCallback === 'function') {
      ackCallback(payload);
    } else {
      socket.emit('sync:all_data', payload);
    }
  });

  // 2. Réception d'une mutation unitaire émise par un appareil
  socket.on('sync:push_mutation', (mutation: SyncMutation, ackCallback?: (res: any) => void) => {
    try {
      if (!mutation || !mutation.table) return;

      const { table, operation, data, id } = mutation;
      if (!centralStore[table]) {
        centralStore[table] = {};
      }

      if (operation === 'PUT' && data) {
        const recordId = data.id || id;
        if (recordId) {
          centralStore[table][recordId] = data;
        }
      } else if (operation === 'DELETE') {
        const recordId = (data && data.id) || id;
        if (recordId && centralStore[table][recordId]) {
          delete centralStore[table][recordId];
        }
      } else if (operation === 'BULK_PUT' && Array.isArray(data)) {
        data.forEach(item => {
          if (item && item.id) {
            centralStore[table][item.id] = item;
          }
        });
      }

      persistStoreToDisk();

      // DIFFUSION INSTANTANÉE À TOUS LES AUTRES APPAREILS CONNECTÉS
      socket.broadcast.emit('sync:broadcast_mutation', mutation);

      if (typeof ackCallback === 'function') {
        ackCallback({ status: 'OK', mutationId: mutation.id });
      }
    } catch (err: any) {
      console.error(`❌ [Sync Server] Erreur traitement mutation:`, err);
      if (typeof ackCallback === 'function') {
        ackCallback({ status: 'ERROR', error: err?.message });
      }
    }
  });

  // 3. Réception d'un lot de mutations en vrac (post-retour de connexion offline)
  socket.on('sync:batch_push', (mutations: SyncMutation[], ackCallback?: (res: any) => void) => {
    try {
      if (!Array.isArray(mutations)) return;

      mutations.forEach(mut => {
        const { table, operation, data, id } = mut;
        if (!centralStore[table]) centralStore[table] = {};

        if (operation === 'PUT' && data && (data.id || id)) {
          centralStore[table][data.id || id] = data;
        } else if (operation === 'DELETE' && ((data && data.id) || id)) {
          delete centralStore[table][(data && data.id) || id];
        } else if (operation === 'BULK_PUT' && Array.isArray(data)) {
          data.forEach((item: any) => {
            if (item && item.id) {
              centralStore[table][item.id] = item;
            }
          });
        }
      });

      persistStoreToDisk();

      // Diffuser le batch aux autres
      socket.broadcast.emit('sync:broadcast_batch', mutations);

      if (typeof ackCallback === 'function') {
        ackCallback({ status: 'OK', processedCount: mutations.length });
      }
    } catch (err: any) {
      console.error(`❌ [Sync Server] Erreur batch push:`, err);
      if (typeof ackCallback === 'function') {
        ackCallback({ status: 'ERROR', error: err?.message });
      }
    }
  });

  // Déconnexion
  socket.on('disconnect', () => {
    activeClientsCount = Math.max(0, activeClientsCount - 1);
    console.log(`🔌 [WebSocket] Client déconnecté: ${socket.id} (Restants: ${activeClientsCount})`);
    io.emit('sync:clients_count', { count: activeClientsCount });
  });
});

// ─── ENDPOINTS REST HTTP ─────────────────────────────────────────────────────

// Health Check pour sondes Cloud (Render, Railway, Fly, VPS)
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ONLINE',
    system: 'BS ALVÉOLES DU SÉNÉGAL SARL — Cloud Sync Hub',
    version: '2.0.0',
    mode: 'CLOUD_REALTIME_SYNC',
    activeClientsCount,
    tablesCount: Object.keys(centralStore).length,
    timestamp: new Date().toISOString()
  });
});

// Récupération complète de toutes les tables en JSON (REST fallback)
app.get('/api/sync/state', (req: Request, res: Response) => {
  res.json({
    serverTime: Date.now(),
    data: centralStore
  });
});

// Sauvegarde manuelle forcée
app.post('/api/sync/persist', (req: Request, res: Response) => {
  persistStoreToDisk();
  res.json({ status: 'PERSISTED', timestamp: new Date().toISOString() });
});

// Démarrage du serveur HTTP + WebSockets
server.listen(PORT, () => {
  console.log(`⚡ [BS Alvéoles] Serveur de Synchronisation Cloud démarré sur http://localhost:${PORT}`);
  console.log(`📡 WebSocket prêt pour connecter simultanément tous les postes et téléphones.`);
});
