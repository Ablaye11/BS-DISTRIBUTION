import { io, Socket } from 'socket.io-client';
import { db, BSDistributionDatabase } from '../db/database';

export type SyncConnectionStatus = 'CONNECTED' | 'CONNECTING' | 'OFFLINE' | 'SYNCING';

export interface SyncStatusState {
  status: SyncConnectionStatus;
  activeClientsCount: number;
  lastSyncTime: Date | null;
  serverUrl: string;
  pendingMutationsCount: number;
}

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

// Liste de toutes les tables Dexie de l'ERP
export const ALL_SYNC_TABLES = [
  'alveoleProducts',
  'rawMaterials',
  'productionShifts',
  'clients',
  'invoices',
  'expenses',
  'stockMovements',
  'notifications',
  'auditLogs',
  'inventorySessions',
  'commercialExitVouchers',
  'commercialReturnVouchers',
  'commercialContracts',
  'users',
  'factorySettings',
  'rejectedRawMaterials',
  'shiftAttendances',
  'rawMaterialReceptions',
  'qualityControls',
  'machineIncidents',
  'supplierReturnVouchers',
  'materialExitRequests',
  'paymentRecords',
  'deliveryNotes',
  'intrantSuppliers',
  'intrantMovements',
  'startupChecklists',
  'dailyOperationalSheets',
  'performanceSemesters',
  'waterRecyclingCycles',
  'clientAchatsPeriodes',
  'operationalProductionSheets'
] as const;

class CloudSyncService {
  private socket: Socket | null = null;
  private serverUrl: string = '';
  private status: SyncConnectionStatus = 'OFFLINE';
  private activeClientsCount: number = 1;
  private lastSyncTime: Date | null = null;
  private isApplyingRemoteMutation: boolean = false;
  private isPulling: boolean = false;
  private lastPullAt: number = 0;
  private remoteInFlightIds: Set<string> = new Set();
  private pendingQueue: SyncMutation[] = [];
  private listeners: Array<(state: SyncStatusState) => void> = [];
  private clientId: string = `client-${Math.random().toString(36).slice(2, 9)}`;
  private isInitialized: boolean = false;

  constructor() {
    // Détermination de l'URL du serveur Cloud :
    // 1. Paramètre manuel dans le localStorage
    // 2. Variable d'environnement VITE_SYNC_SERVER_URL
    // 3. Fallback sur le même hôte en port 5000 ou localhost
    const savedUrl = localStorage.getItem('bs_sync_server_url');
    const envUrl = (import.meta as any).env?.VITE_SYNC_SERVER_URL;
    
    if (savedUrl) {
      this.serverUrl = savedUrl;
    } else if (envUrl) {
      this.serverUrl = envUrl;
    } else {
      // Mode unifié (1 seul serveur : backend + frontend sur la même URL)
      // En dev local sur Vite (5173/3000/4173), pointe vers le backend local port 5000.
      const port = window.location.port;
      const isLocalDevPort = port === '5173' || port === '3000' || port === '4173';
      if (isLocalDevPort) {
        const host = window.location.hostname || 'localhost';
        this.serverUrl = `http://${host}:5000`;
      } else {
        this.serverUrl = window.location.origin;
      }
    }

    // Charger la file d'attente hors-ligne depuis le localStorage
    this.loadPendingQueue();
  }

  public setServerUrl(url: string) {
    this.serverUrl = url.trim();
    localStorage.setItem('bs_sync_server_url', this.serverUrl);
    this.reconnect();
  }

  public getServerUrl(): string {
    return this.serverUrl;
  }

  public getAuthToken(): string | null {
    return localStorage.getItem('bs_auth_token');
  }

  public setAuthToken(token: string) {
    localStorage.setItem('bs_auth_token', token);
    if (this.isInitialized) {
      this.reconnect();
    }
  }

  public clearAuthToken() {
    localStorage.removeItem('bs_auth_token');
    if (this.isInitialized) {
      this.reconnect();
    }
  }

  public getStatus(): SyncStatusState {
    return {
      status: this.status,
      activeClientsCount: this.activeClientsCount,
      lastSyncTime: this.lastSyncTime,
      serverUrl: this.serverUrl,
      pendingMutationsCount: this.pendingQueue.length
    };
  }

  public subscribe(callback: (state: SyncStatusState) => void): () => void {
    this.listeners.push(callback);
    callback(this.getStatus());
    return () => {
      this.listeners = this.listeners.filter(cb => cb !== callback);
    };
  }

  private notifyListeners() {
    const currentState = this.getStatus();
    this.listeners.forEach(cb => cb(currentState));
  }

  private loadPendingQueue() {
    try {
      const saved = localStorage.getItem('bs_pending_sync_queue');
      if (saved) {
        this.pendingQueue = JSON.parse(saved);
      }
    } catch {
      this.pendingQueue = [];
    }
  }

  private savePendingQueue() {
    try {
      localStorage.setItem('bs_pending_sync_queue', JSON.stringify(this.pendingQueue));
    } catch (e) {
      console.warn('[SyncService] Impossible de stocker la queue offline:', e);
    }
  }

  // ─── Initialisation & Connexion WebSocket ──────────────────────────────────
  public init() {
    if (this.isInitialized) return;
    this.isInitialized = true;

    this.attachDatabaseHooks();
    this.connect();

    // Resynchronisation douce au retour sur l'onglet (protégée contre les doublons et le spam)
    if (typeof window !== 'undefined') {
      const triggerSoftPull = () => {
        if (!this.socket?.connected || this.isPulling) return;
        if (Date.now() - this.lastPullAt < 10000) return;
        this.pullAllDataFromServer();
      };
      window.addEventListener('focus', triggerSoftPull);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') triggerSoftPull();
      });
    }
  }

  private reconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.connect();
  }

  private connect() {
    if (!this.serverUrl) return;

    this.status = 'CONNECTING';
    this.notifyListeners();

    try {
      const token = this.getAuthToken();
      this.socket = io(this.serverUrl, {
        auth: token ? { token } : undefined,
        reconnection: true,
        reconnectionAttempts: 2,
        reconnectionDelay: 2000,
        reconnectionDelayMax: 5000,
        timeout: 5000,
        transports: ['websocket', 'polling']
      });

      this.socket.on('connect', () => {
        console.log(`🟢 [Cloud Sync] Connecté au serveur : ${this.serverUrl}`);
        this.status = 'CONNECTED';
        this.notifyListeners();

        // 1. Vider la file d'attente hors-ligne si des actions ont été faites sans réseau
        this.flushPendingQueue();

        // 2. Synchroniser les données complètes depuis le serveur
        this.pullAllDataFromServer();
      });

      this.socket.on('connect_error', () => {
        this.status = 'OFFLINE';
        this.notifyListeners();
      });

      this.socket.on('disconnect', () => {
        console.log(`🔴 [Cloud Sync] Déconnecté du serveur central.`);
        this.status = 'OFFLINE';
        this.notifyListeners();
      });

      this.socket.on('sync:welcome', (info: { clientId: string; activeClientsCount: number }) => {
        this.clientId = info.clientId || this.clientId;
        this.activeClientsCount = info.activeClientsCount || 1;
        this.notifyListeners();
      });

      this.socket.on('sync:clients_count', (data: { count: number }) => {
        this.activeClientsCount = data.count || 1;
        this.notifyListeners();
      });

      // ─── Réception d'une mutation unitaire émise par un autre utilisateur ───
      this.socket.on('sync:broadcast_mutation', async (mutation: SyncMutation) => {
        if (!mutation || mutation.clientId === this.clientId) return;
        await this.applyRemoteMutation(mutation);
      });

      // ─── Réception d'un lot de mutations ─────────────────────────────────
      this.socket.on('sync:broadcast_batch', async (mutations: SyncMutation[]) => {
        if (!Array.isArray(mutations)) return;
        for (const mut of mutations) {
          if (mut.clientId !== this.clientId) {
            await this.applyRemoteMutation(mut);
          }
        }
      });

      // ─── Rechargement forcé (ex: purge admin clean-demo) ─────────────────
      this.socket.on('sync:force_reload', () => {
        this.pullAllDataFromServer();
      });
    } catch (err) {
      console.error('[Cloud Sync] Erreur lors de l\'initialisation socket:', err);
      this.status = 'OFFLINE';
      this.notifyListeners();
    }
  }

  // ─── Récupération complète au démarrage (Initial Pull) ──────────────────────
  public pullAllDataFromServer() {
    if (!this.socket || !this.socket.connected || this.isPulling) return;

    this.isPulling = true;
    this.lastPullAt = Date.now();
    this.status = 'SYNCING';
    this.notifyListeners();

    // Sécurité : éviter que le badge "Synchro..." ne reste bloqué indéfiniment
    const safetyTimer = setTimeout(() => {
      if (this.isPulling) {
        this.isPulling = false;
        this.status = this.socket?.connected ? 'CONNECTED' : 'OFFLINE';
        this.notifyListeners();
      }
    }, 10000);

    this.socket.emit('sync:pull_all', async (response: { serverTime: number; data: Record<string, Record<string, any>> }) => {
      try {
        if (response && response.data) {
          const tablesData = response.data;
          const tableNames = Object.keys(tablesData);

          // Si le serveur a des données, les répliquer dans Dexie local sans bloquer les écritures locales
          if (tableNames.length > 0) {
            for (const tableName of tableNames) {
              const table = (db as any)[tableName];
              if (table && tablesData[tableName]) {
                const records = Object.values(tablesData[tableName]) as any[];
                if (records.length > 0) {
                  const keys = records.map(r => `${tableName}:${r?.id}`).filter(Boolean);
                  keys.forEach(k => this.remoteInFlightIds.add(k));
                  try {
                    await table.bulkPut(records);
                  } finally {
                    keys.forEach(k => this.remoteInFlightIds.delete(k));
                  }
                }
              }
            }
          } else {
            await this.seedServerWithLocalData();
          }

          this.lastSyncTime = new Date();
          this.status = 'CONNECTED';
          this.notifyListeners();
        }
      } catch (err) {
        console.error('[Cloud Sync] Erreur lors de la synchronisation initiale:', err);
        this.status = this.socket?.connected ? 'CONNECTED' : 'OFFLINE';
        this.notifyListeners();
      } finally {
        clearTimeout(safetyTimer);
        this.isPulling = false;
      }
    });
  }

  // Envoi des données initiales locales au serveur si ce dernier est vierge
  private async seedServerWithLocalData() {
    if (!this.socket || !this.socket.connected) return;

    try {
      const initialMutations: SyncMutation[] = [];
      for (const tableName of ALL_SYNC_TABLES) {
        const table = (db as any)[tableName];
        if (table) {
          const rows = await table.toArray();
          if (rows && rows.length > 0) {
            rows.forEach((row: any) => {
              if (row && row.id) {
                initialMutations.push({
                  id: `seed-${tableName}-${row.id}`,
                  table: tableName,
                  operation: 'PUT',
                  data: row,
                  timestamp: Date.now(),
                  clientId: this.clientId
                });
              }
            });
          }
        }
      }

      if (initialMutations.length > 0) {
        console.log(`📤 [Cloud Sync] Envoi de la base initiale au serveur (${initialMutations.length} enregistrements)...`);
        this.socket.emit('sync:batch_push', initialMutations);
      }
    } catch (err) {
      console.warn('[Cloud Sync] Erreur lors du seed initial:', err);
    }
  }

  // ─── Application d'une modification reçue d'un autre utilisateur ──────────
  private async applyRemoteMutation(mutation: SyncMutation) {
    const table = (db as any)[mutation.table];
    if (!table) return;

    const targetId = mutation.data?.id || mutation.id;
    const lockKey = `${mutation.table}:${targetId}`;
    try {
      this.remoteInFlightIds.add(lockKey);

      if (mutation.operation === 'PUT' && mutation.data) {
        await table.put(mutation.data);
      } else if (mutation.operation === 'DELETE') {
        const idToDelete = mutation.data?.id || mutation.id;
        if (idToDelete) {
          await table.delete(idToDelete);
        }
      } else if (mutation.operation === 'BULK_PUT' && Array.isArray(mutation.data)) {
        const keys = mutation.data.map((r: any) => `${mutation.table}:${r?.id}`);
        keys.forEach(k => this.remoteInFlightIds.add(k));
        try {
          await table.bulkPut(mutation.data);
        } finally {
          keys.forEach(k => this.remoteInFlightIds.delete(k));
        }
      }

      this.lastSyncTime = new Date();
      this.notifyListeners();
    } catch (err) {
      console.error(`[Cloud Sync] Erreur application mutation sur ${mutation.table}:`, err);
    } finally {
      this.remoteInFlightIds.delete(lockKey);
    }
  }

  // ─── Écoute des modifications locales (Hooks Dexie) ───────────────────────
  private attachDatabaseHooks() {
    ALL_SYNC_TABLES.forEach(tableName => {
      const table = (db as any)[tableName];
      if (!table) return;

      // Hook Création / Insertion
      table.hook('creating', (primKey: any, obj: any) => {
        const id = primKey || obj.id;
        if (this.remoteInFlightIds.has(`${tableName}:${id}`)) return;
        this.queueOrEmitMutation({
          id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          table: tableName,
          operation: 'PUT',
          data: { ...obj, id: id || obj.id },
          timestamp: Date.now(),
          clientId: this.clientId
        });
      });

      // Hook Mise à jour
      table.hook('updating', (modifications: any, primKey: any, obj: any) => {
        const id = primKey || obj.id;
        if (this.remoteInFlightIds.has(`${tableName}:${id}`)) return;
        const updatedRecord = { ...obj, ...modifications, id };
        this.queueOrEmitMutation({
          id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          table: tableName,
          operation: 'PUT',
          data: updatedRecord,
          timestamp: Date.now(),
          clientId: this.clientId
        });
      });

      // Hook Suppression
      table.hook('deleting', (primKey: any) => {
        if (this.remoteInFlightIds.has(`${tableName}:${primKey}`)) return;
        this.queueOrEmitMutation({
          id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          table: tableName,
          operation: 'DELETE',
          data: { id: primKey },
          timestamp: Date.now(),
          clientId: this.clientId
        });
      });
    });
  }

  // ─── Envoi immédiat ou mise en file d'attente hors-ligne ──────────────────
  private queueOrEmitMutation(mutation: SyncMutation) {
    if (this.socket && this.socket.connected) {
      this.socket.emit('sync:push_mutation', mutation);
      this.lastSyncTime = new Date();
      this.notifyListeners();
    } else {
      // Pas de réseau : on enregistre dans la queue locale
      this.pendingQueue.push(mutation);
      this.savePendingQueue();
      this.notifyListeners();
    }
  }

  // Envoi de toutes les mutations en attente dès le retour du réseau
  private flushPendingQueue() {
    if (this.pendingQueue.length === 0 || !this.socket || !this.socket.connected) return;

    const toSend = [...this.pendingQueue];
    this.pendingQueue = [];
    this.savePendingQueue();
    this.notifyListeners();

    console.log(`📤 [Cloud Sync] Envoi de ${toSend.length} modifications effectuées hors-ligne...`);
    this.socket.emit('sync:batch_push', toSend, (ack: any) => {
      this.lastSyncTime = new Date();
      this.notifyListeners();
    });
  }

  // Forcer une synchronisation manuelle
  public forceSyncNow() {
    this.flushPendingQueue();
    this.pullAllDataFromServer();
  }
}

export const cloudSyncService = new CloudSyncService();

