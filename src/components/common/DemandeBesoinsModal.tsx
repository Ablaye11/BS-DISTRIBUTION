import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { MaterialExitRequest, User } from '../../types';
import {
  X, ShieldCheck, UserCheck, Clock, CheckCircle2, AlertTriangle,
  Boxes, PackageCheck, XCircle, Lock, CheckSquare, Square
} from 'lucide-react';

interface DemandeBesoinsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: User | null;
  targetDemandeId?: string | null;
  targetNotifId?: string | null;
}

export const DemandeBesoinsModal: React.FC<DemandeBesoinsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  targetDemandeId,
  targetNotifId
}) => {
  const role = currentUser?.role;
  // STRICT : Seule l'Assistante peut valider ou rejeter une expression des besoins
  const isAssistante = role === 'ASSISTANTE';
  // Le Magasinier ne valide PAS l'autorisation : il consulte le statut et confirme la livraison physique si validée
  const isMagasinier = role === 'MAGASINIER' || role === 'RESPONSABLE_STOCK';

  const demandes = useLiveQuery(
    () => db.materialExitRequests.orderBy('date').reverse().toArray()
  ) || [];

  const [motifRejet, setMotifRejet] = useState<Record<string, string>>({});
  const [showRejetBox, setShowRejetBox] = useState<Record<string, boolean>>({});
  const [livraisonInfo, setLivraisonInfo] = useState<Record<string, { receptionnePar: string; obs: string }>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchMotifRejet, setBatchMotifRejet] = useState('');
  const [showBatchRejetBox, setShowBatchRejetBox] = useState(false);

  // Filtrer les demandes pertinentes selon l'appelant
  const demandesAffichees: MaterialExitRequest[] = useMemo(() => {
    if (targetDemandeId) {
      return demandes.filter(d => d.id === targetDemandeId);
    }
    if (isAssistante) {
      return demandes.filter(d => d.statut === 'EN_ATTENTE_AUTORISATION' || d.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE');
    }
    if (isMagasinier) {
      return demandes.filter(d =>
        d.statut === 'EN_ATTENTE_AUTORISATION' ||
        d.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE' ||
        d.statut === 'VALIDEE_ASSISTANTE'
      );
    }
    return demandes.slice(0, 15);
  }, [demandes, targetDemandeId, isAssistante, isMagasinier]);

  const pendingAffichees = useMemo(
    () =>
      demandesAffichees.filter(
        d => d.statut === 'EN_ATTENTE_AUTORISATION' || d.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE'
      ),
    [demandesAffichees]
  );

  // Pré-cocher automatiquement toutes les demandes en attente à l'ouverture
  useEffect(() => {
    if (isOpen && isAssistante) {
      setSelectedIds(pendingAffichees.map(d => d.id));
    }
  }, [isOpen, isAssistante, pendingAffichees.length]);

  if (!isOpen) return null;

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === pendingAffichees.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(pendingAffichees.map(d => d.id));
    }
  };

  // Validation GLOBALE de toutes les demandes cochées (1 seule notification groupée)
  const handleValiderSelectionGlobale = async () => {
    if (!isAssistante) return;
    const toValidate = pendingAffichees.filter(d => selectedIds.includes(d.id));
    if (toValidate.length === 0) {
      alert('Veuillez cocher au moins une demande à valider.');
      return;
    }

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const assistanteNom = currentUser?.name || 'Assistante de Direction';

    const datesToSync = new Set<string>();
    for (const req of toValidate) {
      await db.materialExitRequests.update(req.id, {
        statut: 'VALIDEE_ASSISTANTE',
        valideeParAssistante: assistanteNom,
        dateValidationAssistante: dateStr,
        heureValidationAssistante: heureStr,
        commentaireAssistante: `Validée en lot par ${assistanteNom} (Validation globale).`
      });
      datesToSync.add(req.date);
    }

    // Synchroniser les Fiches 1 éventuelles pour ces dates
    for (const d of datesToSync) {
      const fiches1 = await db.dailyOperationalSheets
        .filter(f => f.date === d && f.typeFiche === 'FICHE_1_RECEPTION_TRI' && f.statutValidation !== 'VALIDE')
        .toArray();
      for (const f1 of fiches1) {
        await db.dailyOperationalSheets.update(f1.id, {
          statutValidation: 'VALIDE',
          dateValidation: dateStr,
          heureValidation: heureStr,
          valideParRole: 'ASSISTANTE',
          valideParNom: assistanteNom
        });
      }
    }

    // Marquer toutes les notifications "en attente" comme lues si plus rien n'est en attente
    if (targetNotifId) {
      await db.notifications.update(targetNotifId, { isRead: true });
    }
    const remainingPending = pendingAffichees.length - toValidate.length;
    if (remainingPending <= 0) {
      const pendingNotifs = await db.notifications
        .filter(n => !n.isRead && (n.title?.toLowerCase().includes('attente') || n.message?.toLowerCase().includes('attente')))
        .toArray();
      for (const pn of pendingNotifs) {
        await db.notifications.update(pn.id, { isRead: true });
      }
    }

    const resumeLignes = toValidate
      .map(r => `• ${r.numeroDemande} : ${r.mpNom} (${r.quantiteKgDemandee} kg/L)`)
      .join('\n');

    await db.notifications.add({
      id: `notif-mag-batch-${Date.now()}`,
      type: 'stock',
      title: `✅ ${toValidate.length} demande(s) VALIDÉE(S) par l'Assistante`,
      message: `${assistanteNom} a validé globalement ${toValidate.length} bon(s) :\n${resumeLignes}\nVous pouvez procéder à la sortie physique.`,
      date: dateStr,
      heure: heureStr,
      isRead: false,
      priorite: 'HAUTE'
    });

    await db.notifications.add({
      id: `notif-prod-batch-${Date.now()}`,
      type: 'production',
      title: `✅ Expression des Besoins validée (${toValidate.length} bon(s))`,
      message: `${assistanteNom} a validé votre sélection de ${toValidate.length} bon(s). Le Magasinier peut maintenant vous livrer.`,
      date: dateStr,
      heure: heureStr,
      isRead: false
    });

    await db.auditLogs.add({
      id: `audit-val-batch-${Date.now()}`,
      timestamp: now.toISOString(),
      userNom: assistanteNom,
      userRole: 'ASSISTANTE',
      action: 'VALIDATION_GLOBALE_ASSISTANTE',
      entite: 'STOCK',
      description: `Validation globale de ${toValidate.length} demande(s) : ${toValidate.map(r => r.numeroDemande).join(', ')}.`
    });

    setSelectedIds([]);
    if (remainingPending <= 0) {
      onClose();
    }
  };

  // Rejet GLOBAL des demandes cochées
  const handleRejeterSelectionGlobale = async () => {
    if (!isAssistante) return;
    const motif = batchMotifRejet.trim();
    if (!motif) {
      alert('Veuillez saisir un motif de rejet.');
      return;
    }
    const toReject = pendingAffichees.filter(d => selectedIds.includes(d.id));
    if (toReject.length === 0) return;

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const assistanteNom = currentUser?.name || 'Assistante de Direction';

    for (const req of toReject) {
      await db.materialExitRequests.update(req.id, {
        statut: 'REJETEE',
        valideeParAssistante: assistanteNom,
        dateValidationAssistante: dateStr,
        heureValidationAssistante: heureStr,
        motifRefus: motif,
        commentaireAssistante: `Rejetée en lot par ${assistanteNom} : ${motif}`
      });
    }

    await db.notifications.add({
      id: `notif-prod-rejbatch-${Date.now()}`,
      type: 'production',
      title: `❌ ${toReject.length} demande(s) REJETÉE(S) par l'Assistante`,
      message: `${assistanteNom} a rejeté ${toReject.length} bon(s) : ${toReject.map(r => r.numeroDemande).join(', ')}.\nMotif : ${motif}`,
      date: dateStr,
      heure: heureStr,
      isRead: false,
      priorite: 'URGENTE'
    });

    setSelectedIds([]);
    setBatchMotifRejet('');
    setShowBatchRejetBox(false);
  };

  const handleValiderAssistante = async (req: MaterialExitRequest) => {
    if (!isAssistante) return;
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const assistanteNom = currentUser?.name || 'Assistante de Direction';

    await db.materialExitRequests.update(req.id, {
      statut: 'VALIDEE_ASSISTANTE',
      valideeParAssistante: assistanteNom,
      dateValidationAssistante: dateStr,
      heureValidationAssistante: heureStr,
      commentaireAssistante: `Vérifiée et validée par l'Assistante depuis le Tableau de bord.`
    });

    // Synchroniser la Fiche 1 (Expression des Besoins) dans les Fiches Opérationnelles du jour
    const fiches1 = await db.dailyOperationalSheets
      .filter(f => f.date === req.date && f.typeFiche === 'FICHE_1_RECEPTION_TRI' && f.statutValidation !== 'VALIDE')
      .toArray();
    for (const f1 of fiches1) {
      await db.dailyOperationalSheets.update(f1.id, {
        statutValidation: 'VALIDE',
        dateValidation: dateStr,
        heureValidation: heureStr,
        valideParRole: 'ASSISTANTE',
        valideParNom: assistanteNom
      });
    }

    if (targetNotifId) {
      await db.notifications.update(targetNotifId, { isRead: true });
    }

    // Notifier le Magasinier
    await db.notifications.add({
      id: `notif-mag-val-${Date.now()}`,
      type: 'stock',
      title: `✅ Demande ${req.numeroDemande} VALIDÉE par l'Assistante`,
      message: `${assistanteNom} a validé ${req.quantiteKgDemandee} kg/L de ${req.mpNom} pour ${req.demandeurNom}. Vous pouvez livrer les matières au Chef de Production.`,
      date: dateStr,
      heure: heureStr,
      isRead: false,
      priorite: 'HAUTE',
      demandeId: req.id
    });

    // Notifier le Chef de Production
    await db.notifications.add({
      id: `notif-prod-val-${Date.now()}`,
      type: 'production',
      title: `✅ Expression des Besoins ${req.numeroDemande} validée`,
      message: `${assistanteNom} a validé votre demande de ${req.quantiteKgDemandee} kg/L de ${req.mpNom}. Le Magasinier est autorisé à vous livrer.`,
      date: dateStr,
      heure: heureStr,
      isRead: false,
      demandeId: req.id
    });

    await db.auditLogs.add({
      id: `audit-val-dash-${Date.now()}`,
      timestamp: now.toISOString(),
      userNom: assistanteNom,
      userRole: 'ASSISTANTE',
      action: 'VALIDATION_ASSISTANTE_EXPRESSION_BESOIN',
      entite: 'STOCK',
      description: `Validation directe depuis tableau de bord : ${req.numeroDemande} (${req.quantiteKgDemandee} kg/L ${req.mpNom}).`
    });
  };

  const handleRejeterAssistante = async (req: MaterialExitRequest) => {
    if (!isAssistante) return;
    const motif = (motifRejet[req.id] || '').trim();
    if (!motif) {
      alert('Veuillez saisir un motif de rejet.');
      return;
    }

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const assistanteNom = currentUser?.name || 'Assistante de Direction';

    await db.materialExitRequests.update(req.id, {
      statut: 'REJETEE',
      valideeParAssistante: assistanteNom,
      dateValidationAssistante: dateStr,
      heureValidationAssistante: heureStr,
      motifRefus: motif,
      commentaireAssistante: `Rejetée par l'Assistante : ${motif}`
    });

    if (targetNotifId) {
      await db.notifications.update(targetNotifId, { isRead: true });
    }

    await db.notifications.add({
      id: `notif-prod-rej-${Date.now()}`,
      type: 'production',
      title: `❌ Demande ${req.numeroDemande} REJETÉE par l'Assistante`,
      message: `${assistanteNom} a rejeté la demande de ${req.quantiteKgDemandee} kg/L de ${req.mpNom}. Motif : ${motif}`,
      date: dateStr,
      heure: heureStr,
      isRead: false,
      priorite: 'URGENTE',
      demandeId: req.id
    });
  };

  const handleConfirmerLivraisonMagasinier = async (req: MaterialExitRequest) => {
    if (!isMagasinier || req.statut !== 'VALIDEE_ASSISTANTE') return;
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const magasinierNom = currentUser?.name || 'Magasinier';
    const info = livraisonInfo[req.id] || { receptionnePar: req.demandeurNom, obs: '' };
    const bonNum = `BS-${dateStr.replace(/-/g, '')}-${req.numeroDemande.split('-').pop() || '01'}`;

    // 1. Vérifier le stock disponible en temps réel avant toute livraison
    const mp = await db.rawMaterials.get(req.mpId);
    if (mp) {
      if (mp.stockActuel < req.quantiteKgDemandee) {
        alert(
          `⚠️ STOCK INSUFFISANT EN MAGASIN :\n\n` +
          `Article : ${mp.nom}\n` +
          `Demandé : ${req.quantiteKgDemandee} ${mp.unite}\n` +
          `Disponible : ${mp.stockActuel} ${mp.unite}\n\n` +
          `Livraison bloquée. Veuillez enregistrer une réception d'approvisionnement avant de sortir cette quantité.`
        );
        return;
      }
      const nouveauStock = Number((mp.stockActuel - req.quantiteKgDemandee).toFixed(2));
      await db.rawMaterials.update(req.mpId, { stockActuel: nouveauStock });
      await db.stockMovements.add({
        id: `mvt-sortie-prod-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        date: dateStr,
        heure: heureStr,
        type: 'SORTIE_PULPEUR',
        articleType: 'MATIERE_PREMIERE',
        articleId: req.mpId,
        articleNom: req.mpNom,
        quantite: req.quantiteKgDemandee,
        unite: mp.unite,
        referenceLot: bonNum,
        motif: `Livraison production (${req.numeroDemande}) - Validée par ${req.valideeParAssistante || 'Assistante'}`,
        responsable: magasinierNom
      });
    }

    // 2. Mettre à jour la demande
    await db.materialExitRequests.update(req.id, {
      statut: 'APPROUVEE_DESTOCKEE',
      autorisePar: magasinierNom,
      dateReception: dateStr,
      heureReception: heureStr,
      receptionnePar: info.receptionnePar || req.demandeurNom,
      numeroBonSortieGenere: bonNum,
      observations: info.obs
        ? `${req.observations || ''} | Livraison Magasinier (${magasinierNom}): ${info.obs}`
        : `${req.observations || ''} | Livrée au Chef de Production par ${magasinierNom} (${bonNum}).`
    });

    if (targetNotifId) {
      await db.notifications.update(targetNotifId, { isRead: true });
    }

    // Notifier le Chef de Production et l'Assistante que les produits ont été livrés
    await db.notifications.add({
      id: `notif-liv-prod-${Date.now()}`,
      type: 'stock',
      title: `📦 Besoins livrés — ${req.numeroDemande} (${bonNum})`,
      message: `Le Magasinier (${magasinierNom}) a livré ${req.quantiteKgDemandee} kg/L de ${req.mpNom} à ${info.receptionnePar || req.demandeurNom}.`,
      date: dateStr,
      heure: heureStr,
      isRead: false,
      demandeId: req.id
    });

    await db.auditLogs.add({
      id: `audit-mag-liv-${Date.now()}`,
      timestamp: now.toISOString(),
      userNom: magasinierNom,
      userRole: (role as any) || 'MAGASINIER',
      action: 'LIVRAISON_MATIERES_MAGASINIER',
      entite: 'STOCK',
      description: `Livraison physique effectuée par ${magasinierNom} pour ${req.numeroDemande} (${bonNum}) — ${req.quantiteKgDemandee} kg/L de ${req.mpNom} remis à ${info.receptionnePar || req.demandeurNom}.`
    });
  };

  return (
    <div className="fixed inset-0 z-[800] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 my-8 space-y-5 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
              isAssistante ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'
            }`}>
              {isAssistante ? <ShieldCheck className="w-5 h-5" /> : <Boxes className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-black text-base text-slate-900">
                {isAssistante
                  ? 'Détails & Validation des Expressions de Besoins'
                  : isMagasinier
                  ? 'Suivi des Demandes & Livraison Magasin'
                  : 'Détails de l’Expression des Besoins'}
              </h3>
              <p className="text-xs text-slate-500">
                {isAssistante
                  ? 'Vérifiez chaque détail avant de valider ou rejeter directement depuis votre tableau de bord.'
                  : isMagasinier
                  ? 'Consultez le statut de validation Assistante et renseignez la livraison une fois les matières remises.'
                  : 'Consultation en temps réel du statut de la demande.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barre d'actions groupées Assistante (cases à cocher + validation globale) */}
        {isAssistante && pendingAffichees.length > 0 && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 space-y-2.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="flex items-center gap-2 text-xs font-black text-amber-950 cursor-pointer"
              >
                {selectedIds.length === pendingAffichees.length ? (
                  <CheckSquare className="w-4 h-4 text-emerald-700" />
                ) : (
                  <Square className="w-4 h-4 text-amber-700" />
                )}
                <span>
                  {selectedIds.length === pendingAffichees.length
                    ? `Tout décocher (${pendingAffichees.length})`
                    : `Tout cocher (${pendingAffichees.length})`}
                </span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={() => setShowBatchRejetBox(v => !v)}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs disabled:opacity-40 cursor-pointer"
                >
                  Rejeter ({selectedIds.length})
                </button>
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={handleValiderSelectionGlobale}
                  className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-sm flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Valider la sélection ({selectedIds.length})</span>
                </button>
              </div>
            </div>

            {showBatchRejetBox && (
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Motif obligatoire du rejet groupé..."
                  value={batchMotifRejet}
                  onChange={e => setBatchMotifRejet(e.target.value)}
                  className="flex-1 text-xs p-2 rounded-xl border border-rose-300 bg-white"
                />
                <button
                  type="button"
                  onClick={handleRejeterSelectionGlobale}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer"
                >
                  Confirmer Rejet
                </button>
              </div>
            )}
          </div>
        )}

        {/* Liste des demandes */}
        <div className="overflow-y-auto space-y-4 pr-1">
          {demandesAffichees.length === 0 ? (
            <div className="text-center py-8 text-slate-500 text-xs">
              Aucune demande correspondante trouvée ou toutes les demandes ont déjà été traitées.
            </div>
          ) : (
            demandesAffichees.map(req => {
              const enAttente = req.statut === 'EN_ATTENTE_AUTORISATION' || req.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE';
              const valideeAssistante = req.statut === 'VALIDEE_ASSISTANTE';
              const livree = req.statut === 'APPROUVEE_DESTOCKEE';
              const rejetee = req.statut === 'REJETEE';
              const isChecked = selectedIds.includes(req.id);

              return (
                <div
                  key={req.id}
                  className={`p-4 rounded-2xl border space-y-3 transition-all ${
                    isAssistante && enAttente && isChecked
                      ? 'border-emerald-400 bg-emerald-50/40 ring-1 ring-emerald-300'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  {/* Ligne Statut & Numéro */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                    <div className="flex items-center gap-2">
                      {isAssistante && enAttente && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelect(req.id)}
                          className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                          title="Inclure dans la validation globale"
                        />
                      )}
                      <span className="text-xs font-mono font-black text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                        {req.numeroDemande}
                      </span>
                    </div>

                    {enAttente && (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> En attente validation Assistante
                      </span>
                    )}
                    {valideeAssistante && (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-900 border border-emerald-300 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Validée par l'Assistante — Prête à livrer
                      </span>
                    )}
                    {livree && (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-blue-100 text-blue-900 border border-blue-300 flex items-center gap-1">
                        <PackageCheck className="w-3.5 h-3.5" /> Livrée au Chef de Production ({req.numeroBonSortieGenere || 'OK'})
                      </span>
                    )}
                    {rejetee && (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-rose-100 text-rose-900 border border-rose-300 flex items-center gap-1">
                        <XCircle className="w-3.5 h-3.5" /> Rejetée par l'Assistante
                      </span>
                    )}
                  </div>

                  {/* Détails complets */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <span className="text-[11px] text-slate-500 block">Demandeur :</span>
                      <span className="font-bold text-slate-900 flex items-center gap-1">
                        <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                        {req.demandeurNom}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">Date, Heure & Ligne :</span>
                      <span className="font-bold text-slate-800">
                        {req.date} à {req.heure} • {req.ligneProduction}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">Matière / Intrant demandé :</span>
                      <span className="font-black text-slate-900">{req.mpNom}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">Quantité demandée :</span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-indigo-600 text-white font-black inline-block">
                        {req.quantiteKgDemandee} kg / L
                      </span>
                    </div>
                  </div>

                  {req.motifBesoins && (
                    <div className="text-xs bg-white p-2.5 rounded-xl border border-slate-200/80 text-slate-700">
                      <span className="font-bold text-slate-500 text-[10px] uppercase block mb-0.5">Motif :</span>
                      {req.motifBesoins}
                    </div>
                  )}

                  {req.valideeParAssistante && (
                    <div className="text-[11px] text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                      ✅ Validée par <strong>{req.valideeParAssistante}</strong> le {req.dateValidationAssistante} à {req.heureValidationAssistante}
                    </div>
                  )}

                  {livree && req.receptionnePar && (
                    <div className="text-[11px] text-blue-900 bg-blue-50 px-3 py-1.5 rounded-xl border border-blue-200">
                      📦 Remis à <strong>{req.receptionnePar}</strong> le {req.dateReception} à {req.heureReception}
                    </div>
                  )}

                  {/* ACTIONS ASSISTANTE (Seule autorisée à valider/rejeter) */}
                  {isAssistante && enAttente && (
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      {showRejetBox[req.id] && (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Motif obligatoire du rejet..."
                            value={motifRejet[req.id] || ''}
                            onChange={e => setMotifRejet(prev => ({ ...prev, [req.id]: e.target.value }))}
                            className="flex-1 text-xs p-2 rounded-xl border border-rose-300 bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleRejeterAssistante(req)}
                            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer"
                          >
                            Confirmer Rejet
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowRejetBox(prev => ({ ...prev, [req.id]: !prev[req.id] }))}
                          className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs cursor-pointer"
                        >
                          Rejeter
                        </button>
                        <button
                          type="button"
                          onClick={() => handleValiderAssistante(req)}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Valider & Autoriser la Sortie</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* VUE MAGASINIER : Attente si non validée, ou formulaire de livraison si validée */}
                  {isMagasinier && enAttente && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center gap-2">
                      <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        <strong>Livraison bloquée :</strong> En attente de validation par l'Assistante. Vous ne pouvez pas valider ni sortir ces matières avant son accord.
                      </span>
                    </div>
                  )}

                  {isMagasinier && valideeAssistante && (
                    <div className="pt-2 border-t border-slate-200 space-y-2.5 bg-white p-3 rounded-xl border">
                      <div className="text-[11px] font-black text-blue-900 flex items-center gap-1.5">
                        <PackageCheck className="w-4 h-4 text-blue-600" />
                        Renseigner la livraison physique au Chef de Production :
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Nom du réceptionnaire (Chef Prod)"
                          value={livraisonInfo[req.id]?.receptionnePar ?? req.demandeurNom}
                          onChange={e =>
                            setLivraisonInfo(prev => ({
                              ...prev,
                              [req.id]: { receptionnePar: e.target.value, obs: prev[req.id]?.obs || '' }
                            }))
                          }
                          className="text-xs p-2 rounded-xl border border-slate-300"
                        />
                        <input
                          type="text"
                          placeholder="Observation livraison (lot, poids réel...)"
                          value={livraisonInfo[req.id]?.obs || ''}
                          onChange={e =>
                            setLivraisonInfo(prev => ({
                              ...prev,
                              [req.id]: { receptionnePar: prev[req.id]?.receptionnePar ?? req.demandeurNom, obs: e.target.value }
                            }))
                          }
                          className="text-xs p-2 rounded-xl border border-slate-300"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleConfirmerLivraisonMagasinier(req)}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
                        >
                          <PackageCheck className="w-4 h-4" />
                          <span>Confirmer Livraison Effectuée</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-slate-100 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};

