import { db } from '../db/database';
import { SystemNotification, User } from '../types';

/**
 * Détermine si une notification constitue une alerte opérationnelle de production
 * nécessitant un traitement explicite ("Traiter" / "En cours de traitement").
 */
export function isProductionAlert(n: SystemNotification): boolean {
  const title = (n.title || '').toLowerCase();
  // Les confirmations positives ne constituent pas des alertes bloquantes
  if (
    title.startsWith('✅') ||
    title.includes('validée') ||
    title.includes('validé') ||
    title.includes('livrée') ||
    title.includes('livré')
  ) {
    return false;
  }

  return (
    n.type === 'urgent' ||
    (n.type === 'production' &&
      (n.priorite === 'URGENTE' ||
        n.priorite === 'HAUTE' ||
        title.includes('alerte') ||
        title.includes('panne') ||
        title.includes('incident') ||
        title.includes('blocage') ||
        title.includes('rebut') ||
        title.includes('arrêt') ||
        title.includes('arret')))
  );
}

/**
 * Retourne vrai tant que l'alerte n'a pas été explicitement clôturée par "Traiter".
 * ("NON_TRAITEE" et "EN_COURS_TRAITEMENT" maintiennent le blocage de la production.)
 */
export function isBlockingProductionAlert(n: SystemNotification): boolean {
  if (!isProductionAlert(n)) return false;
  return n.statutTraitement !== 'TRAITEE';
}

export async function marquerAlerteEnCours(
  notif: SystemNotification,
  currentUser?: User | null
): Promise<void> {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const userNom = currentUser?.name || 'Utilisateur';

  await db.notifications.update(notif.id, {
    statutTraitement: 'EN_COURS_TRAITEMENT',
    traiteePar: userNom,
    dateTraitement: dateStr,
    heureTraitement: heureStr
  });

  await db.auditLogs.add({
    id: `audit-alerte-encours-${Date.now()}`,
    timestamp: now.toISOString(),
    userNom,
    userRole: (currentUser?.role as any) || 'RESPONSABLE_PRODUCTION',
    action: 'ALERTE_EN_COURS_TRAITEMENT',
    entite: 'PRODUCTION',
    description: `Alerte « ${notif.title} » passée en cours de traitement par ${userNom}. Le blocage de la production reste maintenu jusqu'au clic sur « Traiter ».`
  });
}

export async function marquerAlerteTraitee(
  notif: SystemNotification,
  currentUser?: User | null
): Promise<void> {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const userNom = currentUser?.name || 'Utilisateur';

  await db.notifications.update(notif.id, {
    statutTraitement: 'TRAITEE',
    isRead: true,
    traiteePar: userNom,
    dateTraitement: dateStr,
    heureTraitement: heureStr
  });

  await db.auditLogs.add({
    id: `audit-alerte-traitee-${Date.now()}`,
    timestamp: now.toISOString(),
    userNom,
    userRole: (currentUser?.role as any) || 'RESPONSABLE_PRODUCTION',
    action: 'ALERTE_TRAITEE_DEBLOCAGE',
    entite: 'PRODUCTION',
    description: `Alerte « ${notif.title} » traitée par ${userNom}. Les processus opérationnels suspendus peuvent reprendre.`
  });
}

