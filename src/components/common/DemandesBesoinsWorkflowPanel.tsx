/**
 * DemandesBesoinsWorkflowPanel.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Panneau de gestion du workflow des demandes d'Expression des Besoins :
 *
 *  1. Chef de Production soumet → statut EN_ATTENTE_AUTORISATION
 *  2. Assistante reçoit notification → peut Valider ou Rejeter → VALIDEE_ASSISTANTE / REJETEE
 *  3. Magasinier voit le statut → s'il est VALIDEE_ASSISTANTE il peut sortir les matières → APPROUVEE_DESTOCKEE
 *
 * Rôles acceptés : ASSISTANTE (peut valider), MAGASINIER (lecture + déstockage),
 *                  RESPONSABLE_STOCK / DIRECTEUR_USINE / SUPER_ADMIN (gestion complète)
 * ─────────────────────────────────────────────────────────────────────────────
 */
import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { MaterialExitRequest, User, UserRole } from '../../types';
import {
  Bell, CheckCircle2, XCircle, Clock, Package, ChevronDown, ChevronUp,
  AlertTriangle, Eye, Printer, Check, X, Info, ShieldCheck, Boxes
} from 'lucide-react';

interface Props {
  currentUser?: User | null;
  onPrintBon?: (req: MaterialExitRequest) => void;
}

// Statuts qui nécessitent l'action de l'Assistante
const EN_ATTENTE = (s: string) =>
  s === 'EN_ATTENTE_AUTORISATION' || s === 'EN_ATTENTE_VALIDATION_ASSISTANTE';

// Badge de statut coloré
const StatutBadge: React.FC<{ statut: string }> = ({ statut }) => {
  if (EN_ATTENTE(statut)) return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300">
      <Clock className="w-3 h-3" /> En attente validation Assistante
    </span>
  );
  if (statut === 'VALIDEE_ASSISTANTE') return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-blue-100 text-blue-800 border border-blue-300">
      <ShieldCheck className="w-3 h-3" /> Validé par Assistante — À déstocker
    </span>
  );
  if (statut === 'APPROUVEE_DESTOCKEE') return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
      <CheckCircle2 className="w-3 h-3" /> Sorti du stock (Magasinier)
    </span>
  );
  if (statut === 'REJETEE') return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-red-100 text-red-700 border border-red-300">
      <XCircle className="w-3 h-3" /> Rejetée
    </span>
  );
  return <span className="text-[10px] text-slate-500">{statut}</span>;
};

export const DemandesBesoinsWorkflowPanel: React.FC<Props> = ({ currentUser, onPrintBon }) => {
  const role: UserRole | undefined = currentUser?.role;

  const isAssistante = role === 'ASSISTANTE';
  const isMagasinier = role === 'MAGASINIER';
  const isGestionnaire = role === 'RESPONSABLE_STOCK' || role === 'DIRECTEUR_USINE' || role === 'SUPER_ADMIN';

  // Droits stricts selon la directive usine :
  // SEULE l'Assistante valide/rejette l'expression des besoins de production
  const peutValider  = isAssistante;
  // Le Magasinier (ou Responsable Stock) effectue la sortie physique une fois validée
  const peutDestocker = isMagasinier || isGestionnaire;

  const demandes = useLiveQuery(
    () => db.materialExitRequests.orderBy('date').reverse().toArray()
  ) || [];

  const [motifRejet, setMotifRejet] = useState<Record<string, string>>({});
  const [showRejet, setShowRejet] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Compteurs pour les badges de notification
  const nbEnAttente    = demandes.filter(d => EN_ATTENTE(d.statut)).length;
  const nbValidesMag   = demandes.filter(d => d.statut === 'VALIDEE_ASSISTANTE').length;

  // ── Action : Assistante Valide une demande ──────────────────────────────────
  const handleValiderAssistante = async (req: MaterialExitRequest) => {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const assistanteNom = currentUser?.name || 'Assistante';

    await db.materialExitRequests.put({
      ...req,
      statut: 'VALIDEE_ASSISTANTE',
      valideeParAssistante: assistanteNom,
      dateValidationAssistante: dateStr,
      heureValidationAssistante: heureStr,
      commentaireAssistante: 'Validée — Sortie autorisée au Magasinier.'
    } as MaterialExitRequest);

    // Synchroniser la Fiche 1 (Expression des Besoins) dans les Fiches Opérationnelles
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

    // Notification pour le Magasinier
    await db.notifications.add({
      id: `notif-mag-valid-${Date.now()}`,
      type: 'stock',
      title: `✅ Demande ${req.numeroDemande} VALIDÉE par l'Assistante`,
      message: `${currentUser?.name || 'Assistante'} a validé la demande de ${req.demandeurNom} pour ${req.quantiteKgDemandee} kg/L de "${req.mpNom}". Vous pouvez procéder à la sortie physique du stock.`,
      date: now.toISOString(),
      isRead: false
    });

    await db.auditLogs.add({
      id: `audit-assist-val-${Date.now()}`,
      timestamp: now.toISOString(),
      userNom: currentUser?.name || 'Assistante',
      userRole: role || 'ASSISTANTE',
      action: 'VALIDATION_ASSISTANTE_EXPRESSION_BESOIN',
      entite: 'STOCK',
      description: `Demande ${req.numeroDemande} validée par l'Assistante. Matière : ${req.mpNom} (${req.quantiteKgDemandee} kg/L). Magasinier notifié pour déstockage.`
    });
  };

  // ── Action : Assistante Rejette une demande ─────────────────────────────────
  const handleRejeterAssistante = async (req: MaterialExitRequest) => {
    const motif = motifRejet[req.id] || 'Rejetée sans motif spécifié';
    const now = new Date();
    await db.materialExitRequests.put({
      ...req,
      statut: 'REJETEE',
      valideeParAssistante: currentUser?.name || 'Assistante',
      dateValidationAssistante: now.toISOString().slice(0, 10),
      heureValidationAssistante: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      commentaireAssistante: motif,
      motifRefus: motif
    } as MaterialExitRequest);

    setShowRejet(prev => ({ ...prev, [req.id]: false }));

    // Notification pour le Chef de Production
    await db.notifications.add({
      id: `notif-prod-rejet-${Date.now()}`,
      type: 'production',
      title: `❌ Demande ${req.numeroDemande} REJETÉE`,
      message: `L'Assistante a rejeté votre demande pour "${req.mpNom}" (${req.quantiteKgDemandee} kg/L). Motif : ${motif}`,
      date: now.toISOString(),
      isRead: false
    });

    await db.auditLogs.add({
      id: `audit-assist-rej-${Date.now()}`,
      timestamp: now.toISOString(),
      userNom: currentUser?.name || 'Assistante',
      userRole: role || 'ASSISTANTE',
      action: 'REJET_ASSISTANTE_EXPRESSION_BESOIN',
      entite: 'STOCK',
      description: `Demande ${req.numeroDemande} REJETÉE par l'Assistante. Motif : ${motif}`
    });
  };

  // ── Action : Magasinier confirme le déstockage physique ────────────────────
  const handleDestocker = async (req: MaterialExitRequest) => {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    await db.materialExitRequests.put({
      ...req,
      statut: 'APPROUVEE_DESTOCKEE',
      autorisePar: req.valideeParAssistante || 'Assistante',
      dateAutorisation: req.dateValidationAssistante || dateStr,
      heureAutorisation: req.heureValidationAssistante || timeStr,
      dateReception: dateStr,
      heureReception: timeStr,
      receptionnePar: req.demandeurNom,
      numeroBonSortieGenere: req.numeroDemande
    });

    // Décrémentation du stock correspondant
    try {
      const rm = await db.rawMaterials.get(req.mpId);
      if (rm) {
        await db.rawMaterials.update(req.mpId, {
          stockActuel: Math.max(0, rm.stockActuel - req.quantiteKgDemandee)
        });
      }
      await db.stockMovements.add({
        id: `mvt-sort-mp-${Date.now()}`,
        date: dateStr,
        heure: timeStr,
        type: 'SORTIE_PULPEUR',
        articleType: 'MATIERE_PREMIERE',
        articleId: req.mpId,
        articleNom: req.mpNom,
        quantite: req.quantiteKgDemandee,
        unite: req.mpNom.toLowerCase().includes('mousse') || req.mpNom.toLowerCase().includes('defoamer') ? 'Litre' : 'Kg',
        responsable: currentUser?.name || 'Magasinier',
        motif: `Sortie magasin validée (Assistante) pour ${req.ligneProduction || 'Production'} — Bon ${req.numeroDemande}`
      });
    } catch (err) {
      console.warn('Décrémentation stock:', err);
    }

    await db.auditLogs.add({
      id: `audit-mag-dest-${Date.now()}`,
      timestamp: now.toISOString(),
      userNom: currentUser?.name || 'Magasinier',
      userRole: role || 'MAGASINIER',
      action: 'DESTOCK_MAGASINIER_EXPRESSION_BESOIN',
      entite: 'STOCK',
      description: `Sortie physique effectuée par ${currentUser?.name || 'Magasinier'} — Bon ${req.numeroDemande} : ${req.quantiteKgDemandee} kg/L de ${req.mpNom} remis à ${req.demandeurNom}.`
    });

    // Notification pour le Chef de Production
    await db.notifications.add({
      id: `notif-prod-dest-${Date.now()}`,
      type: 'production',
      title: `📦 Matières sorties — ${req.numeroDemande}`,
      message: `${currentUser?.name || 'Magasinier'} a sorti ${req.quantiteKgDemandee} kg/L de "${req.mpNom}" du magasin. Les matières sont disponibles en production.`,
      date: now.toISOString(),
      isRead: false
    });
  };

  // ── Tri : d'abord EN_ATTENTE, puis VALIDEE_ASSISTANTE, puis le reste ───────
  const demandesTriees = [...demandes].sort((a, b) => {
    const ordre = (s: string) =>
      EN_ATTENTE(s) ? 0
      : s === 'VALIDEE_ASSISTANTE' ? 1
      : s === 'REJETEE' ? 2
      : 3;
    return ordre(a.statut) - ordre(b.statut) || b.date.localeCompare(a.date);
  });

  // ── Titre selon rôle ────────────────────────────────────────────────────────
  const titre = isAssistante
    ? 'Demandes à Valider (Expression des Besoins — Production)'
    : isMagasinier
    ? 'Suivi des Demandes de Sortie Matières'
    : 'Workflow Expression des Besoins — Toutes Demandes';

  return (
    <div className="space-y-5">

      {/* En-tête avec compteurs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-amber-500" />
            {titre}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {isAssistante && 'Validez ou rejetez les demandes soumises par la Production.'}
            {isMagasinier && 'Consultez le statut des demandes pour procéder aux sorties physiques autorisées.'}
            {isGestionnaire && 'Vue complète du workflow : soumission → validation → déstockage.'}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {nbEnAttente > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 text-amber-900 font-black text-xs border border-amber-300">
              <Clock className="w-3.5 h-3.5" /> {nbEnAttente} en attente
            </span>
          )}
          {nbValidesMag > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-100 text-blue-800 font-black text-xs border border-blue-300">
              <Boxes className="w-3.5 h-3.5" /> {nbValidesMag} à déstocker
            </span>
          )}
        </div>
      </div>

      {/* Message si aucune demande */}
      {demandes.length === 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 text-center">
          <Info className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-500">Aucune demande d'expression des besoins enregistrée.</p>
          <p className="text-xs text-slate-400 mt-1">Les demandes apparaissent ici dès que le Chef de Production valide sa Fiche Opérationnelle.</p>
        </div>
      )}

      {/* Liste des demandes */}
      <div className="space-y-3">
        {demandesTriees.map(req => {
          const isOpen = expanded[req.id];
          const needsAssistante = EN_ATTENTE(req.statut);
          const needsMagasinier = req.statut === 'VALIDEE_ASSISTANTE';

          return (
            <div
              key={req.id}
              className={`rounded-2xl border shadow-sm overflow-hidden transition-all ${
                needsAssistante ? 'border-amber-300 bg-amber-50/40'
                : needsMagasinier ? 'border-blue-300 bg-blue-50/30'
                : req.statut === 'REJETEE' ? 'border-red-200 bg-red-50/20'
                : 'border-emerald-200 bg-emerald-50/20'
              }`}
            >
              {/* Ligne résumé cliquable */}
              <button
                type="button"
                onClick={() => setExpanded(prev => ({ ...prev, [req.id]: !prev[req.id] }))}
                className="w-full flex items-center justify-between p-4 text-left hover:bg-black/5 transition-colors"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <Package className={`w-5 h-5 shrink-0 ${needsAssistante ? 'text-amber-600' : needsMagasinier ? 'text-blue-600' : 'text-emerald-600'}`} />
                  <div>
                    <div className="font-black text-slate-900 text-sm">{req.numeroDemande}</div>
                    <div className="text-xs text-slate-500">{req.mpNom} — <strong>{req.quantiteKgDemandee} {req.mpNom.toLowerCase().includes('mousse') || req.mpNom.toLowerCase().includes('defoamer') ? 'L' : 'kg'}</strong></div>
                  </div>
                  <StatutBadge statut={req.statut} />
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 shrink-0">
                  <span>{req.date} {req.heure}</span>
                  {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </div>
              </button>

              {/* Détail + actions */}
              {isOpen && (
                <div className="border-t border-slate-200/60 p-4 space-y-4 bg-white/80">

                  {/* Infos demande */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="font-bold text-slate-500 uppercase text-[10px] tracking-wider block">Demandeur</span>
                      <span className="font-bold text-slate-800">{req.demandeurNom}</span>
                    </div>
                    <div>
                      <span className="font-bold text-slate-500 uppercase text-[10px] tracking-wider block">Ligne</span>
                      <span className="font-bold text-slate-800">{req.ligneProduction}</span>
                    </div>
                    <div>
                      <span className="font-bold text-slate-500 uppercase text-[10px] tracking-wider block">Motif</span>
                      <span className="text-slate-700">{req.motifBesoins?.slice(0, 80)}{req.motifBesoins?.length > 80 ? '…' : ''}</span>
                    </div>
                    <div>
                      <span className="font-bold text-slate-500 uppercase text-[10px] tracking-wider block">Observations</span>
                      <span className="text-slate-600">{req.observations?.slice(0, 80) || '—'}</span>
                    </div>
                  </div>

                  {/* Info validation Assistante si déjà faite */}
                  {req.valideeParAssistante && (
                    <div className={`text-xs rounded-xl p-3 ${req.statut === 'REJETEE' ? 'bg-red-50 border border-red-200 text-red-800' : 'bg-blue-50 border border-blue-200 text-blue-800'}`}>
                      <strong>Assistante :</strong> {req.valideeParAssistante} — {req.dateValidationAssistante} {req.heureValidationAssistante}
                      {req.commentaireAssistante && <> — {req.commentaireAssistante}</>}
                    </div>
                  )}

                  {/* Info déstockage si fait */}
                  {req.statut === 'APPROUVEE_DESTOCKEE' && (
                    <div className="text-xs rounded-xl p-3 bg-emerald-50 border border-emerald-200 text-emerald-800">
                      <strong>Sorti le :</strong> {req.dateReception} à {req.heureReception} — Remis à {req.receptionnePar}
                    </div>
                  )}

                  {/* ═══ ACTIONS ASSISTANTE ═══ */}
                  {peutValider && needsAssistante && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleValiderAssistante(req)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow transition-all active:scale-95 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> Valider la demande
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowRejet(prev => ({ ...prev, [req.id]: !prev[req.id] }))}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs shadow transition-all active:scale-95 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Rejeter
                        </button>
                      </div>
                      {showRejet[req.id] && (
                        <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-2">
                          <label className="text-xs font-bold text-red-800 block">Motif du rejet *</label>
                          <textarea
                            value={motifRejet[req.id] || ''}
                            onChange={e => setMotifRejet(prev => ({ ...prev, [req.id]: e.target.value }))}
                            rows={2}
                            className="w-full text-xs rounded-lg border border-red-300 p-2 font-medium text-slate-800 resize-none"
                            placeholder="Ex : Stock insuffisant, demande incorrecte, doublon..."
                          />
                          <button
                            type="button"
                            onClick={() => handleRejeterAssistante(req)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-700 hover:bg-red-600 text-white font-black text-xs cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Confirmer le rejet
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ═══ ACTIONS MAGASINIER ═══ */}
                  {peutDestocker && needsMagasinier && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleDestocker(req)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs shadow transition-all active:scale-95 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Confirmer la sortie physique
                      </button>
                      <span className="text-xs text-blue-700 font-semibold">
                        — Validée par l'Assistante. Remettez la matière à la production.
                      </span>
                    </div>
                  )}

                  {/* Info lecture seule pour le Magasinier si en attente */}
                  {isMagasinier && needsAssistante && (
                    <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      En attente de validation par l'Assistante. Vous ne pouvez pas encore sortir cette matière.
                    </div>
                  )}

                  {/* Bouton impression */}
                  {onPrintBon && (
                    <button
                      type="button"
                      onClick={() => onPrintBon(req)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      {EN_ATTENTE(req.statut) ? 'Aperçu Demande' : 'Imprimer Bon de Sortie'}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

