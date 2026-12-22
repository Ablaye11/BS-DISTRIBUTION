import { store } from './db';
import { hashPassword } from './auth';

const INITIAL_USERS = [
  {
    id: 'usr-dir',
    name: 'M. Ndiaye Saliou',
    email: 'directeur@bsalveoles.sn',
    password: 'BS@Directeur2026!',
    role: 'DIRECTEUR_USINE',
    phone: '+221 76 622 59 79',
    department: 'Direction Générale',
    actif: true
  },
  {
    id: 'usr-prod',
    name: 'Amadou Bâ',
    email: 'production@bsalveoles.sn',
    password: 'BS@Prod2026!',
    role: 'RESPONSABLE_PRODUCTION',
    phone: '+221 77 450 11 22',
    department: 'Production & TRS',
    actif: true
  },
  {
    id: 'usr-stock',
    name: 'Modou Faye',
    email: 'stock@bsalveoles.sn',
    password: 'BS@Stock2026!',
    role: 'RESPONSABLE_STOCK',
    phone: '+221 78 300 44 55',
    department: 'Magasin & Matières Premières',
    actif: true
  },
  {
    id: 'usr-com',
    name: 'Ibrahima Ndiaye',
    email: 'responsable.commercial@bsalveoles.sn',
    password: 'BS@RespCom2026!',
    role: 'RESPONSABLE_COMMERCIAL',
    phone: '+221 77 100 00 01',
    department: 'Direction Commerciale',
    actif: true
  },
  {
    id: 'usr-agent-com',
    name: 'Cheikh Sène',
    email: 'commercial@bsalveoles.sn',
    password: 'BS@Com2026!',
    role: 'COMMERCIAL',
    phone: '+221 77 220 33 44',
    department: 'Force de Vente Terrain',
    actif: true
  },
  {
    id: 'usr-cpt',
    name: 'Awa Diop',
    email: 'comptable@bsalveoles.sn',
    password: 'BS@Cpt2026!',
    role: 'COMPTABLE',
    phone: '+221 76 100 00 03',
    department: 'Finance & Trésorerie',
    actif: true
  },
  {
    id: 'usr-audit',
    name: 'Ousmane Diallo',
    email: 'auditeur@bsalveoles.sn',
    password: 'BS@Audit2026!',
    role: 'CONTROLEUR_AUDITEUR',
    phone: '+221 77 888 99 00',
    department: 'Audit & Conformité CDC',
    actif: true
  },
  {
    id: 'usr-super',
    name: 'Super Admin',
    email: 'admin@bsalveoles.sn',
    password: 'BS@Admin2026!',
    role: 'SUPER_ADMIN',
    phone: '+221 78 914 88 88',
    department: 'Système & IT',
    actif: true
  },
  {
    id: 'usr-assistante',
    name: 'Fatou Sarr',
    email: 'assistante@bsalveoles.sn',
    password: 'BS@Assist2026!',
    role: 'ASSISTANTE',
    phone: '+221 77 500 10 20',
    department: 'Administration & Approvisionnement',
    actif: true
  },
  {
    id: 'usr-magasinier',
    name: 'Lamine Diop',
    email: 'magasinier@bsalveoles.sn',
    password: 'BS@Mag2026!',
    role: 'MAGASINIER',
    phone: '+221 76 600 20 30',
    department: 'Magasin Matières Premières',
    actif: true
  }
];

/**
 * Initialise automatiquement les 10 comptes usine (hashés bcrypt) si la table `users` est vide.
 * Indispensable au premier démarrage sur un déploiement Railway vierge avec PostgreSQL.
 */
export async function seedInitialUsersIfEmpty(): Promise<void> {
  if (process.env.SEED_INITIAL_USERS === 'false') return;

  const existingUsers = store.getTable('users');
  if (Object.keys(existingUsers).length > 0) return;

  const today = new Date().toISOString().split('T')[0];
  for (const u of INITIAL_USERS) {
    const passwordHash = await hashPassword(u.password);
    const { password, ...safeFields } = u;
    await store.applyMutation({
      id: `seed-user-${u.id}`,
      table: 'users',
      operation: 'PUT',
      data: {
        ...safeFields,
        passwordHash,
        dateCreation: today,
        dernierAcces: today
      },
      timestamp: Date.now(),
      clientId: 'server-seed'
    });
  }
  console.log(`👥 [Seed] ${INITIAL_USERS.length} comptes utilisateurs initiaux créés (mots de passe hashés bcrypt).`);
}
