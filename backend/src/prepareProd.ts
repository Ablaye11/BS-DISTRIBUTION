import 'dotenv/config';
import { store } from './db';
import { hashPassword } from './auth';

/**
 * Script utilitaire de mise en production :
 *  - Hashe tous les mots de passe utilisateurs encore en clair avec bcrypt
 *  - Option --clean-demo : conserve uniquement `users`, `factorySettings`, `alveoleProducts`, `rawMaterials`, `intrantSuppliers`
 *
 * Usage :
 *   npm run build && node dist/prepareProd.js
 *   npm run build && node dist/prepareProd.js --clean-demo
 */
const KEEP_TABLES_ON_CLEAN = new Set([
  'users',
  'factorySettings',
  'alveoleProducts',
  'rawMaterials',
  'intrantSuppliers'
]);

async function main() {
  const cleanDemo = process.argv.includes('--clean-demo');
  await store.init();

  const all = store.getAll(false);
  const users = all.users || {};
  let hashedCount = 0;

  for (const [id, user] of Object.entries<any>(users)) {
    if (user?.password && !String(user.password).startsWith('$2')) {
      const passwordHash = await hashPassword(String(user.password));
      const { password, ...rest } = user;
      await store.applyMutation({
        id: `prod-hash-${id}-${Date.now()}`,
        table: 'users',
        operation: 'PUT',
        data: { ...rest, passwordHash },
        timestamp: Date.now(),
        clientId: 'prepare-prod'
      });
      hashedCount++;
    }
  }

  let deletedCount = 0;
  if (cleanDemo) {
    for (const [table, rows] of Object.entries(all)) {
      if (KEEP_TABLES_ON_CLEAN.has(table) || !rows) continue;
      for (const recordId of Object.keys(rows)) {
        await store.applyMutation({
          id: `prod-clean-${table}-${recordId}-${Date.now()}`,
          table,
          operation: 'DELETE',
          data: { id: recordId },
          timestamp: Date.now(),
          clientId: 'prepare-prod'
        });
        deletedCount++;
      }
    }
  }

  console.log(`✅ Préparation production terminée (${store.mode}) :`);
  console.log(`   - Mots de passe hashés (bcrypt) : ${hashedCount}`);
  if (cleanDemo) {
    console.log(`   - Enregistrements de démo supprimés : ${deletedCount}`);
  }

  await store.close();
}

main().catch(err => {
  console.error('❌ Erreur prepareProd:', err);
  process.exit(1);
});

