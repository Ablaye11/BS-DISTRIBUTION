import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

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

const DATA_DIR = path.resolve(__dirname, '../data');
const STORE_FILE = path.join(DATA_DIR, 'sync_store.json');

export type StorageMode = 'postgres' | 'file';

// Tables autorisées à être synchronisées (liste blanche sécurité)
export const ALLOWED_TABLES = new Set([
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
]);

/**
 * Supprime les champs sensibles (mot de passe) avant tout envoi vers un client.
 */
export function sanitizeRecord(table: string, record: any): any {
  if (!record || typeof record !== 'object') return record;
  if (table !== 'users') return record;
  const { password, passwordHash, ...safe } = record;
  return safe;
}

export function sanitizeStoreForClient(
  store: Record<string, Record<string, any>>
): Record<string, Record<string, any>> {
  const sanitized: Record<string, Record<string, any>> = {};
  for (const [table, rows] of Object.entries(store)) {
    if (table === 'users' && rows && typeof rows === 'object') {
      sanitized.users = {};
      for (const [id, user] of Object.entries(rows)) {
        sanitized.users[id] = sanitizeRecord('users', user);
      }
    } else {
      sanitized[table] = rows;
    }
  }
  return sanitized;
}

class UnifiedStore {
  public mode: StorageMode = 'file';
  private pool: Pool | null = null;
  private memoryStore: Record<string, Record<string, any>> = {};
  private saveTimeout: NodeJS.Timeout | null = null;

  public async init(): Promise<void> {
    const databaseUrl = process.env.DATABASE_URL?.trim();

    if (databaseUrl) {
      try {
        const useSsl =
          !databaseUrl.includes('localhost') &&
          !databaseUrl.includes('127.0.0.1') &&
          process.env.DATABASE_SSL !== 'false';

        this.pool = new Pool({
          connectionString: databaseUrl,
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
          max: 10,
          idleTimeoutMillis: 30000
        });

        await this.pool.query('SELECT 1');
        await this.runPostgresMigrations();
        await this.loadFromPostgres();

        // Si PostgreSQL est vide mais sync_store.json existe, importer automatiquement
        if (Object.keys(this.memoryStore).length === 0 && fs.existsSync(STORE_FILE)) {
          await this.importLocalJsonIntoPostgres();
        }

        this.mode = 'postgres';
        console.log(`🐘 [DB] Connecté à PostgreSQL (${Object.keys(this.memoryStore).length} tables chargées).`);
        return;
      } catch (err) {
        console.error('❌ [DB] Échec connexion PostgreSQL, bascule sur stockage fichier atomique :', err);
        this.pool = null;
      }
    }

    this.mode = 'file';
    this.loadFromDisk();
  }

  private async runPostgresMigrations(): Promise<void> {
    if (!this.pool) return;
    const sql = `
      CREATE TABLE IF NOT EXISTS erp_records (
        table_name TEXT NOT NULL,
        record_id  TEXT NOT NULL,
        data       JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (table_name, record_id)
      );
      CREATE INDEX IF NOT EXISTS idx_erp_records_table_name ON erp_records (table_name);
      CREATE INDEX IF NOT EXISTS idx_erp_records_updated_at ON erp_records (updated_at DESC);
      CREATE TABLE IF NOT EXISTS sync_events (
        id BIGSERIAL PRIMARY KEY,
        mutation_id TEXT,
        table_name TEXT NOT NULL,
        record_id TEXT,
        operation TEXT NOT NULL CHECK (operation IN ('PUT', 'DELETE', 'BULK_PUT')),
        user_nom TEXT,
        user_role TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `;
    await this.pool.query(sql);
  }

  private async loadFromPostgres(): Promise<void> {
    if (!this.pool) return;
    const res = await this.pool.query('SELECT table_name, record_id, data FROM erp_records');
    const store: Record<string, Record<string, any>> = {};
    for (const row of res.rows) {
      if (!store[row.table_name]) store[row.table_name] = {};
      store[row.table_name][row.record_id] = row.data;
    }
    this.memoryStore = store;
  }

  private async importLocalJsonIntoPostgres(): Promise<void> {
    if (!this.pool || !fs.existsSync(STORE_FILE)) return;
    try {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const jsonStore = JSON.parse(raw) as Record<string, Record<string, any>>;
      let count = 0;
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        for (const [table, rows] of Object.entries(jsonStore)) {
          if (!ALLOWED_TABLES.has(table) || !rows || typeof rows !== 'object') continue;
          for (const [recordId, data] of Object.entries(rows)) {
            await client.query(
              `INSERT INTO erp_records (table_name, record_id, data, updated_at)
               VALUES ($1, $2, $3::jsonb, NOW())
               ON CONFLICT (table_name, record_id) DO NOTHING`,
              [table, recordId, JSON.stringify(data)]
            );
            count++;
          }
        }
        await client.query('COMMIT');
        this.memoryStore = jsonStore;
        console.log(`🚚 [DB] Migration automatique de sync_store.json vers PostgreSQL : ${count} enregistrement(s).`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    } catch (err) {
      console.error('❌ [DB] Erreur migration sync_store.json -> PostgreSQL :', err);
    }
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, 'utf-8');
        this.memoryStore = JSON.parse(raw);
        console.log(`📦 [DB] Données locales chargées depuis ${STORE_FILE} (${Object.keys(this.memoryStore).length} tables).`);
      } else {
        console.log('ℹ️ [DB] Aucune donnée existante, démarrage avec store vierge.');
        this.memoryStore = {};
      }
    } catch (err) {
      console.error('❌ [DB] Erreur chargement sync_store.json :', err);
      this.memoryStore = {};
    }
  }

  private scheduleDiskPersist(): void {
    if (this.saveTimeout) clearTimeout(this.saveTimeout);
    this.saveTimeout = setTimeout(() => {
      try {
        if (!fs.existsSync(DATA_DIR)) {
          fs.mkdirSync(DATA_DIR, { recursive: true });
        }
        // Écriture atomique (fichier temporaire + rename) pour éviter toute corruption
        const tmpFile = `${STORE_FILE}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(this.memoryStore, null, 2), 'utf-8');
        fs.renameSync(tmpFile, STORE_FILE);
      } catch (err) {
        console.error('❌ [DB] Erreur écriture atomique sur disque :', err);
      }
    }, 300);
  }

  public getAll(sanitized = true): Record<string, Record<string, any>> {
    return sanitized ? sanitizeStoreForClient(this.memoryStore) : this.memoryStore;
  }

  public getTable(table: string): Record<string, any> {
    return this.memoryStore[table] || {};
  }

  public getTablesCount(): number {
    return Object.keys(this.memoryStore).length;
  }

  public async applyMutation(mutation: SyncMutation): Promise<boolean> {
    const { table, operation, data, id, userNom, userRole } = mutation;
    if (!table || !ALLOWED_TABLES.has(table)) return false;

    if (!this.memoryStore[table]) {
      this.memoryStore[table] = {};
    }

    if (operation === 'PUT' && data) {
      const recordId = data.id || id;
      if (!recordId) return false;

      // Préserver passwordHash existant si une mise à jour user arrive sans mot de passe
      let mergedData = data;
      if (table === 'users' && this.memoryStore.users?.[recordId]) {
        const prev = this.memoryStore.users[recordId];
        if (!data.password && !data.passwordHash && (prev.password || prev.passwordHash)) {
          mergedData = {
            ...data,
            ...(prev.passwordHash ? { passwordHash: prev.passwordHash } : {}),
            ...(prev.password ? { password: prev.password } : {})
          };
        }
      }

      this.memoryStore[table][recordId] = mergedData;

      if (this.mode === 'postgres' && this.pool) {
        await this.pool.query(
          `INSERT INTO erp_records (table_name, record_id, data, updated_at)
           VALUES ($1, $2, $3::jsonb, NOW())
           ON CONFLICT (table_name, record_id)
           DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
          [table, String(recordId), JSON.stringify(mergedData)]
        );
        await this.pool.query(
          `INSERT INTO sync_events (mutation_id, table_name, record_id, operation, user_nom, user_role)
           VALUES ($1, $2, $3, 'PUT', $4, $5)`,
          [id || null, table, String(recordId), userNom || null, userRole || null]
        );
      } else {
        this.scheduleDiskPersist();
      }
      return true;
    }

    if (operation === 'DELETE') {
      const recordId = (data && data.id) || id;
      if (!recordId) return false;

      if (this.memoryStore[table][recordId]) {
        delete this.memoryStore[table][recordId];
      }

      if (this.mode === 'postgres' && this.pool) {
        await this.pool.query(
          'DELETE FROM erp_records WHERE table_name = $1 AND record_id = $2',
          [table, String(recordId)]
        );
        await this.pool.query(
          `INSERT INTO sync_events (mutation_id, table_name, record_id, operation, user_nom, user_role)
           VALUES ($1, $2, $3, 'DELETE', $4, $5)`,
          [id || null, table, String(recordId), userNom || null, userRole || null]
        );
      } else {
        this.scheduleDiskPersist();
      }
      return true;
    }

    if (operation === 'BULK_PUT' && Array.isArray(data)) {
      if (this.mode === 'postgres' && this.pool) {
        const client = await this.pool.connect();
        try {
          await client.query('BEGIN');
          for (const item of data) {
            if (!item || !item.id) continue;
            this.memoryStore[table][item.id] = item;
            await client.query(
              `INSERT INTO erp_records (table_name, record_id, data, updated_at)
               VALUES ($1, $2, $3::jsonb, NOW())
               ON CONFLICT (table_name, record_id)
               DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
              [table, String(item.id), JSON.stringify(item)]
            );
          }
          await client.query(
            `INSERT INTO sync_events (mutation_id, table_name, record_id, operation, user_nom, user_role)
             VALUES ($1, $2, NULL, 'BULK_PUT', $3, $4)`,
            [id || null, table, userNom || null, userRole || null]
          );
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      } else {
        for (const item of data) {
          if (item && item.id) {
            this.memoryStore[table][item.id] = item;
          }
        }
        this.scheduleDiskPersist();
      }
      return true;
    }

    return false;
  }

  public async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
    }
  }
}

export const store = new UnifiedStore();

