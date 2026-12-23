/**
 * NotificationsAnnoncesModule.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Panneau Officiel des Annonces, Alertes & Directives Usine
 * BS ALVÉOLES DU SÉNÉGAL SARL
 *
 * Fonctionnalités :
 *  - Hub centralisé des annonces de direction et alertes opérationnelles
 *  - Format Bulletin Board / Tableau d'affichage avec priorités & épingles
 *  - Actions directes pour l'Assistante (validation) et le Magasinier (sortie)
 *  - Publication d'annonces de service par la Direction & l'Assistante
 * ─────────────────────────────────────────────────────────────────────────────
 */

import React, { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { SystemNotification, User, UserRole, MaterialExitRequest } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { DemandeBesoinsModal } from '../../components/common/DemandeBesoinsModal';
import {
  isProductionAlert,
  isBlockingProductionAlert,
  marquerAlerteEnCours,
  marquerAlerteTraitee
} from '../../utils/productionAlerts';
import {
  Megaphone, Bell, AlertTriangle, CheckCircle2, Clock, Pin,
  Filter, Plus, Search, Check, Trash2, Eye, ShieldCheck,
  Building2, Sparkles, Send, X, AlertOctagon, Boxes, Gauge,
  Calendar, UserCheck, MessageSquare, Tag, ArrowRight
} from 'lucide-react';

interface NotificationsAnnoncesModuleProps {
  currentUser?: User | null;
  onNavigateTab?: (tab: any) => void;
}

export const NotificationsAnnoncesModule: React.FC<NotificationsAnnoncesModuleProps> = ({
  currentUser,
  onNavigateTab
}) => {
  const { currentTheme } = useTheme();
  const role: UserRole | undefined = currentUser?.role;

  const isDirection = role === 'DIRECTEUR_USINE' || role === 'SUPER_ADMIN';
  // STRICT : seul le rôle ASSISTANTE peut valider les expressions de besoins
  const isAssistante = role === 'ASSISTANTE';
  const isMagasinier = role === 'MAGASINIER' || role === 'RESPONSABLE_STOCK';
  const isChefProd = role === 'RESPONSABLE_PRODUCTION';
  // Direction peut lire/publier mais PAS valider les besoins matières
  const canValidateBesoins = isAssistante;
  const canPublish = isDirection || isAssistante || isChefProd;

  // Données Dexie réactives
  const notifications = useLiveQuery(() => db.notifications.toArray()) || [];
  const exitRequests = useLiveQuery(() => db.materialExitRequests.toArray()) || [];
  const pendingOperationalSheets = useLiveQuery(() =>
    db.dailyOperationalSheets.filter(f => f.statutValidation === 'EN_ATTENTE_VALIDATION').toArray()
  ) || [];
  const canApproveSuite = isAssistante || isDirection;
  const [selectedFicheIds, setSelectedFicheIds] = useState<string[]>([]);
  const [showBatchBesoinsModal, setShowBatchBesoinsModal] = useState<{ open: boolean; notifId?: string | null }>({ open: false });

  // États locaux
  const [selectedCategory, setSelectedCategory] = useState<string>('TOUTES');
  const [filterStatut, setFilterStatut] = useState<'TOUS' | 'NON_LUES' | 'EPINGLES'>('TOUS');
  const [searchTerm, setSearchTerm] = useState('');
  const [showModalNewAnnonce, setShowModalNewAnnonce] = useState(false);

  // Modal de prévisualisation avant validation (ASSISTANTE uniquement)
  const [previewData, setPreviewData] = useState<{
    notif: SystemNotification;
    req: MaterialExitRequest | null;
  } | null>(null);
  const [motifRejetModal, setMotifRejetModal] = useState('');
  const [magasinierModal, setMagasinierModal] = useState<{ open: boolean; demandeId?: string | null; notifId?: string | null }>({ open: false });

  // Formulaire nouvelle annonce
  const [nouvelleAnnonce, setNouvelleAnnonce] = useState({
    title: '',
    message: '',
    type: 'annonce_direction' as SystemNotification['type'],
    priorite: 'NORMALE' as 'NORMALE' | 'HAUTE' | 'URGENTE',
    estEpingle: false,
    actionUrl: ''
  });

  // Compteurs statistiques
  const nbNonLues = notifications.filter(n => !n.isRead).length;
  const nbUrgentes = notifications.filter(
    n => (n.priorite === 'URGENTE' || n.type === 'urgent') && n.statutTraitement !== 'TRAITEE'
  ).length;
  const nbAlertesBloquantes = notifications.filter(isBlockingProductionAlert).length;
  const nbDemandesAttenteAssistante = exitRequests.filter(r => r.statut === 'EN_ATTENTE_AUTORISATION' || r.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE').length;
  const nbBonsPretsMagasinier = exitRequests.filter(r => r.statut === 'VALIDEE_ASSISTANTE').length;

  // Filtrage et tri des annonces
  const annoncesFiltrees = useMemo(() => {
    return notifications
      .filter(n => {
        // Filtre catégorie
        if (selectedCategory !== 'TOUTES') {
          if (selectedCategory === 'ALERTES_BLOQUANTES' && !isBlockingProductionAlert(n)) return false;
          if (selectedCategory === 'VALIDATIONS_BESOINS' && !(n.title?.includes('attente') || n.message?.includes('attente') || n.title?.includes('Expression des Besoins') || n.demandeId)) return false;
          if (selectedCategory === 'URGENTE' && n.priorite !== 'URGENTE' && n.type !== 'urgent') return false;
          if (selectedCategory === 'STOCK' && n.type !== 'stock') return false;
          if (selectedCategory === 'PRODUCTION' && n.type !== 'production') return false;
          if (selectedCategory === 'DIRECTION' && n.type !== 'annonce_direction') return false;
          if (selectedCategory === 'FINANCE' && n.type !== 'finance') return false;
        }
        // Filtre statut
        if (filterStatut === 'NON_LUES' && n.isRead) return false;
        if (filterStatut === 'EPINGLES' && !n.estEpingle) return false;
        // Recherche textuelle
        if (searchTerm.trim()) {
          const q = searchTerm.toLowerCase();
          const matchTitle = n.title?.toLowerCase().includes(q);
          const matchMsg = n.message?.toLowerCase().includes(q);
          const matchAuteur = n.auteurNom?.toLowerCase().includes(q);
          if (!matchTitle && !matchMsg && !matchAuteur) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Les épinglées en premier
        if (a.estEpingle && !b.estEpingle) return -1;
        if (!a.estEpingle && b.estEpingle) return 1;
        // Puis non-lues
        if (!a.isRead && b.isRead) return -1;
        if (a.isRead && !b.isRead) return 1;
        // Puis tri par date décroissante
        return (b.date || '').localeCompare(a.date || '');
      });
  }, [notifications, selectedCategory, filterStatut, searchTerm]);

  // Actions
  const handleMarkAsRead = async (id: string) => {
    await db.notifications.update(id, { isRead: true });
  };

  const handleMarkAllAsRead = async () => {
    const unreadIds = notifications.filter(n => !n.isRead).map(n => n.id);
    for (const id of unreadIds) {
      await db.notifications.update(id, { isRead: true });
    }
  };

  const handleDeleteNotification = async (id: string) => {
    if (confirm('Supprimer cette annonce du panneau ?')) {
      await db.notifications.delete(id);
    }
  };

  const handleToggleEpingle = async (n: SystemNotification) => {
    await db.notifications.update(n.id, { estEpingle: !n.estEpingle });
  };

  // Publication d'une nouvelle annonce
  const handlePublierAnnonce = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nouvelleAnnonce.title.trim() || !nouvelleAnnonce.message.trim()) {
      alert('Veuillez renseigner le titre et le contenu de l’annonce.');
      return;
    }

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    const newNotif: SystemNotification = {
      id: `notif-user-${Date.now()}`,
      type: nouvelleAnnonce.type,
      title: nouvelleAnnonce.title.trim(),
      message: nouvelleAnnonce.message.trim(),
      date: dateStr,
      heure: heureStr,
      isRead: false,
      auteurNom: currentUser?.name || 'Direction Usine',
      auteurRole: currentUser?.role || 'DIRECTEUR_USINE',
      priorite: nouvelleAnnonce.priorite,
      estEpingle: nouvelleAnnonce.estEpingle,
      actionUrl: nouvelleAnnonce.actionUrl || undefined,
      statutTraitement:
        nouvelleAnnonce.type === 'urgent' ||
        (nouvelleAnnonce.type === 'production' && (nouvelleAnnonce.priorite === 'URGENTE' || nouvelleAnnonce.priorite === 'HAUTE'))
          ? 'NON_TRAITEE'
          : undefined
    };

    await db.notifications.add(newNotif);

    await db.auditLogs.add({
      id: `audit-notif-${Date.now()}`,
      timestamp: now.toISOString(),
      userNom: currentUser?.name || 'Direction Usine',
      userRole: (currentUser?.role as any) || 'DIRECTEUR_USINE',
      action: 'PUBLICATION_ANNONCE_USINE',
      entite: 'COMMUNICATION',
      description: `Nouvelle annonce publiée : « ${newNotif.title} » (Priorité: ${newNotif.priorite})`
    });

    setShowModalNewAnnonce(false);
    setNouvelleAnnonce({
      title: '',
      message: '',
      type: 'annonce_direction',
      priorite: 'NORMALE',
      estEpingle: false,
      actionUrl: ''
    });

    alert('📢 Annonce officielle publiée avec succès sur le tableau d’affichage usine !');
  };

  // Trouver la demande correspondante à une notification
  const findReqForNotif = (notif: SystemNotification): MaterialExitRequest | null => {
    if (notif.demandeId) {
      const byId = exitRequests.find(r => r.id === notif.demandeId);
      if (byId) return byId;
    }
    const allText = `${notif.title} ${notif.message}`;
    const found = exitRequests.find(r => r.numeroDemande && allText.includes(r.numeroDemande));
    if (found) return found;

    const pending = exitRequests.filter(r => r.statut === 'EN_ATTENTE_AUTORISATION' || r.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE');
    return pending.length > 0 ? pending[0] : null;
  };

  // Ouverture du modal de vérification préalable (STRICT ASSISTANTE)
  const handleOuvrirVerification = (notif: SystemNotification) => {
    const req = findReqForNotif(notif);
    setPreviewData({ notif, req });
    setMotifRejetModal('');
  };

  // Validation confirmée après vérification détaillée par l'Assistante
  const handleConfirmerValidationModal = async () => {
    if (!previewData) return;
    const { notif, req } = previewData;
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const assistanteNom = currentUser?.name || 'Fatou Sarr (Assistante)';

    if (req) {
      await db.materialExitRequests.update(req.id, {
        statut: 'VALIDEE_ASSISTANTE',
        valideeParAssistante: assistanteNom,
        dateValidationAssistante: dateStr,
        heureValidationAssistante: heureStr,
        commentaireAssistante: `Vérifié et validé par l'Assistante via le Panneau d'Annonces.`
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

      // Notification pour le Magasinier (prêt au déstockage)
      await db.notifications.add({
        id: `notif-mag-valid-${Date.now()}`,
        type: 'stock',
        title: `✅ Demande ${req.numeroDemande} VALIDÉE par l'Assistante`,
        message: `${assistanteNom} a vérifié et validé la sortie de ${req.quantiteKgDemandee} kg/L de ${req.mpNom} (${req.ligneProduction}, ${req.shift}). Vous pouvez procéder à la sortie physique.`,
        date: dateStr,
        heure: heureStr,
        isRead: false,
        priorite: 'HAUTE',
        demandeId: req.id
      });
    }

    await db.notifications.update(notif.id, { isRead: true });
    setPreviewData(null);
    alert(`✅ Expression des besoins validée avec succès par l'Assistante !\nLe Magasinier a été notifié pour préparer et délivrer le stock.`);
  };

  // Rejet de la demande avec motif par l'Assistante
  const handleRejeterModal = async () => {
    if (!previewData) return;
    if (!motifRejetModal.trim()) {
      alert('Veuillez renseigner le motif du rejet pour informer le Chef de Production.');
      return;
    }
    const { notif, req } = previewData;
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const assistanteNom = currentUser?.name || 'Fatou Sarr (Assistante)';

    if (req) {
      await db.materialExitRequests.update(req.id, {
        statut: 'REJETEE',
        valideeParAssistante: assistanteNom,
        dateValidationAssistante: dateStr,
        heureValidationAssistante: heureStr,
        motifRefus: motifRejetModal.trim(),
        commentaireAssistante: `Demande rejetée par l'Assistante : ${motifRejetModal.trim()}`
      });

      // Notifier le Chef de Production du rejet
      await db.notifications.add({
        id: `notif-prod-refus-${Date.now()}`,
        type: 'production',
        title: `❌ Demande ${req.numeroDemande} REJETÉE par l'Assistante`,
        message: `L'Assistante (${assistanteNom}) a rejeté la demande de ${req.quantiteKgDemandee} kg de ${req.mpNom}.\nMotif : ${motifRejetModal.trim()}`,
        date: dateStr,
        heure: heureStr,
        isRead: false,
        priorite: 'URGENTE',
        demandeId: req.id
      });
    }

    await db.notifications.update(notif.id, { isRead: true });
    setPreviewData(null);
    alert(`❌ Demande rejetée. Le Chef de Production a été notifié du motif.`);
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      
      {/* ══════════════════════════════════════════════════════════════════
          EN-TÊTE : PANNEAU OFFICIEL DES ANNONCES & DIRECTIVES USINE
          ══════════════════════════════════════════════════════════════════ */}
      <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 text-white rounded-3xl p-6 sm:p-7 shadow-xl border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500 text-slate-950 flex items-center gap-1.5 shadow-sm">
                <Megaphone className="w-3.5 h-3.5" /> Hub Officiel de Communication
              </span>
              <span className="px-3 py-1 rounded-full text-[10px] font-bold bg-white/10 text-slate-300 border border-white/15">
                BS ALVÉOLES DU SÉNÉGAL SARL
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-3">
              Panneau des Annonces & Alertes Usine
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Tableau d'affichage interactif en temps réel : validations des besoins matières, consignes de direction, alertes de production et déstockages magasinier.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {canPublish && (
              <button
                type="button"
                onClick={() => setShowModalNewAnnonce(true)}
                className="px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-lg flex items-center gap-2 cursor-pointer active:scale-95 transition-all shadow-amber-500/20"
              >
                <Plus className="w-4 h-4" />
                <span>Publier une Annonce</span>
              </button>
            )}
            {nbNonLues > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className="px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/20 flex items-center gap-2 transition-all cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Tout marquer comme lu</span>
              </button>
            )}
          </div>
        </div>

        {/* ── Cartouches d'indicateurs clés ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-white/10">
          <div className="bg-white/5 rounded-2xl p-3.5 border border-white/10">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Annonces Actives</span>
            <div className="text-xl sm:text-2xl font-black text-white mt-0.5">{notifications.length}</div>
            <span className="text-[10px] text-amber-400 font-semibold">{nbNonLues} non lue(s)</span>
          </div>

          <div className="bg-white/5 rounded-2xl p-3.5 border border-white/10">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Alertes Urgentes</span>
            <div className="text-xl sm:text-2xl font-black text-rose-400 mt-0.5">{nbUrgentes}</div>
            <span className="text-[10px] text-slate-400 font-medium">Priorité haute</span>
          </div>

          <div className="bg-white/5 rounded-2xl p-3.5 border border-white/10">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Attente Assistante</span>
            <div className="text-xl sm:text-2xl font-black text-amber-400 mt-0.5">{nbDemandesAttenteAssistante}</div>
            <span className="text-[10px] text-slate-400 font-medium">Besoins à valider</span>
          </div>

          <div className="bg-white/5 rounded-2xl p-3.5 border border-white/10">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Prêts Déstockage Magasin</span>
            <div className="text-xl sm:text-2xl font-black text-emerald-400 mt-0.5">{nbBonsPretsMagasinier}</div>
            <span className="text-[10px] text-emerald-300 font-medium">Sorties autorisées</span>
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          BARRE D'ACTIONS, FILTRES ET RECHERCHE
          ══════════════════════════════════════════════════════════════════ */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        
        {/* Filtres de catégorie */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
          {[
            { id: 'TOUTES', label: 'Toutes' },
            { id: 'ALERTES_BLOQUANTES', label: `🚨 Alertes bloquantes (${nbAlertesBloquantes})` },
            { id: 'VALIDATIONS_BESOINS', label: `📦 Validations besoins (${nbDemandesAttenteAssistante})` },
            { id: 'STOCK', label: 'Magasin & Stocks' },
            { id: 'PRODUCTION', label: '⚙️ Production Shuliy' },
            { id: 'DIRECTION', label: '📣 Directives Direction' },
            { id: 'FINANCE', label: '💰 Trésorerie & Achats' }
          ].map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all shrink-0 cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Recherche et filtres d'état */}
        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Rechercher une annonce..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 transition-colors"
            />
          </div>

          <select
            value={filterStatut}
            onChange={e => setFilterStatut(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700"
          >
            <option value="TOUS">Tous les statuts</option>
            <option value="NON_LUES">Non lues ({nbNonLues})</option>
            <option value="EPINGLES">📌 Épinglées</option>
          </select>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          BANNIÈRE ALERTE PRODUCTION BLOQUANTE
          ══════════════════════════════════════════════════════════════════ */}
      {nbAlertesBloquantes > 0 && (
        <div className="bg-rose-50 border-2 border-rose-400 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-3">
            <AlertOctagon className="w-6 h-6 text-rose-600 shrink-0 mt-0.5 animate-pulse" />
            <div>
              <h3 className="text-sm font-black text-rose-900">
                Production suspendue — {nbAlertesBloquantes} alerte(s) non traitée(s)
              </h3>
              <p className="text-xs text-rose-800 mt-0.5">
                Tout le processus opérationnel de production reste bloqué tant que l'alerte est en cours de traitement. Cliquez sur <strong>« Traiter »</strong> pour débloquer et poursuivre les opérations.
              </p>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-black uppercase tracking-wider shrink-0 self-start sm:self-center">
            Blocage actif
          </span>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          SUITE OPÉRATIONNELLE : FICHES EN ATTENTE D'APPROBATION (ASSISTANTE & DIRECTEUR)
          ══════════════════════════════════════════════════════════════════ */}
      {canApproveSuite && pendingOperationalSheets.length > 0 && (
        <div className="bg-indigo-50/90 border-2 border-indigo-300 rounded-3xl p-4 sm:p-5 space-y-3 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-indigo-950">
                  Suite Opérationnelle — {pendingOperationalSheets.length} fiche(s) en attente d'approbation
                </h3>
                <p className="text-xs text-indigo-800 mt-0.5">
                  Cochez les fiches conformes puis cliquez sur <strong>« Approuver »</strong> pour valider l'avancement de la production en temps réel.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (selectedFicheIds.length === pendingOperationalSheets.length) {
                    setSelectedFicheIds([]);
                  } else {
                    setSelectedFicheIds(pendingOperationalSheets.map(f => f.id));
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-white border border-indigo-300 text-indigo-900 font-bold text-xs cursor-pointer"
              >
                {selectedFicheIds.length === pendingOperationalSheets.length ? 'Tout décocher' : 'Tout cocher'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targets =
                    selectedFicheIds.length > 0
                      ? pendingOperationalSheets.filter(f => selectedFicheIds.includes(f.id))
                      : pendingOperationalSheets;
                  if (targets.length === 0) return;
                  const now = new Date();
                  const dateStr = now.toISOString().slice(0, 10);
                  const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
                  const approbateur = currentUser?.name || 'Direction / Assistante';
                  for (const f of targets) {
                    await db.dailyOperationalSheets.update(f.id, {
                      statutValidation: 'VALIDE',
                      dateValidation: dateStr,
                      heureValidation: heureStr,
                      valideParRole: currentUser?.role || 'ASSISTANTE',
                      valideParNom: approbateur
                    });
                  }
                  await db.notifications.add({
                    id: `notif-fiches-app-${Date.now()}`,
                    type: 'production',
                    title: `✅ ${targets.length} fiche(s) opérationnelle(s) approuvée(s)`,
                    message: `${approbateur} a approuvé : ${targets.map(t => t.numeroFiche).join(', ')} à ${heureStr}.`,
                    date: dateStr,
                    heure: heureStr,
                    isRead: false
                  });
                  await db.auditLogs.add({
                    id: `audit-fiches-app-${Date.now()}`,
                    timestamp: now.toISOString(),
                    userNom: approbateur,
                    userRole: (currentUser?.role as any) || 'ASSISTANTE',
                    action: 'APPROBATION_SUITE_OPERATIONNELLE',
                    entite: 'PRODUCTION',
                    description: `Approbation de ${targets.length} fiche(s) : ${targets.map(t => t.numeroFiche).join(', ')}.`
                  });
                  setSelectedFicheIds([]);
                }}
                className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {selectedFicheIds.length > 0
                    ? `Approuver la sélection (${selectedFicheIds.length})`
                    : `Tout approuver (${pendingOperationalSheets.length})`}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {pendingOperationalSheets.map(fiche => {
              const isChecked = selectedFicheIds.includes(fiche.id);
              return (
                <div
                  key={fiche.id}
                  className={`p-3 rounded-2xl bg-white border flex items-center justify-between gap-3 ${
                    isChecked ? 'border-emerald-400 ring-1 ring-emerald-300' : 'border-indigo-200'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() =>
                        setSelectedFicheIds(prev =>
                          prev.includes(fiche.id) ? prev.filter(x => x !== fiche.id) : [...prev, fiche.id]
                        )
                      }
                      className="w-4 h-4 mt-0.5 accent-emerald-600 cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-black text-slate-900 truncate">
                        {fiche.numeroFiche} • {fiche.typeFiche.replace(/^FICHE_\d+_/, '').replace(/_/g, ' ')}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {fiche.date} à {fiche.heure} — Chef : {fiche.chefEquipe}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const now = new Date();
                      const dateStr = now.toISOString().slice(0, 10);
                      const heureStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
                      const approbateur = currentUser?.name || 'Direction / Assistante';
                      await db.dailyOperationalSheets.update(fiche.id, {
                        statutValidation: 'VALIDE',
                        dateValidation: dateStr,
                        heureValidation: heureStr,
                        valideParRole: currentUser?.role || 'ASSISTANTE',
                        valideParNom: approbateur
                      });
                      await db.notifications.add({
                        id: `notif-fiche-ok-${Date.now()}`,
                        type: 'production',
                        title: `✅ Fiche ${fiche.numeroFiche} approuvée`,
                        message: `${approbateur} a approuvé la fiche ${fiche.numeroFiche} à ${heureStr}.`,
                        date: dateStr,
                        heure: heureStr,
                        isRead: false
                      });
                      setSelectedFicheIds(prev => prev.filter(x => x !== fiche.id));
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] shrink-0 cursor-pointer"
                  >
                    Approuver
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          GRILLE DES ANNONCES (FORMAT BULLETIN BOARD)
          ══════════════════════════════════════════════════════════════════ */}
      {annoncesFiltrees.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 space-y-3 shadow-sm">
          <div className="w-16 h-16 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Megaphone className="w-8 h-8" />
          </div>
          <h3 className="text-base font-black text-slate-800">Aucune annonce trouvée</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Aucune alerte ou directive ne correspond à vos filtres actuels. Modifiez vos critères ou publiez une nouvelle note d'information.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {annoncesFiltrees.map(n => {
            const isUrgent = n.priorite === 'URGENTE' || n.type === 'urgent';
            const isStock = n.type === 'stock';
            const isProd = n.type === 'production';
            const isDir = n.type === 'annonce_direction';

            // Détection RÉELLE en base si la demande liée est encore en attente (évite que le bouton "revienne" après validation)
            const texteEstDemande =
              n.title?.includes('attente') ||
              n.message?.includes('attente') ||
              n.title?.includes('Expression des Besoins');
            const reqLiee = n.demandeId
              ? exitRequests.find(r => r.id === n.demandeId)
              : undefined;
            const reqLieeEncoreEnAttente = reqLiee
              ? reqLiee.statut === 'EN_ATTENTE_AUTORISATION' || reqLiee.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE'
              : false;
            const estNotificationPositive =
              n.title?.startsWith('✅') || n.title?.includes('VALIDÉE') || n.title?.includes('validée') || n.title?.includes('approuvée');
            const isDemandeAttente =
              !estNotificationPositive &&
              !n.isRead &&
              (reqLiee ? reqLieeEncoreEnAttente : texteEstDemande && nbDemandesAttenteAssistante > 0);
            const isDemandeDejaTraitee =
              !estNotificationPositive &&
              texteEstDemande &&
              !isDemandeAttente &&
              nbDemandesAttenteAssistante === 0;
            const isBonValide = n.title?.includes('VALIDÉE') || n.title?.includes('Validée') || n.title?.includes('déstocker');
            const isAlerteProd = isProductionAlert(n);
            const isAlerteTraitee = n.statutTraitement === 'TRAITEE';
            const isAlerteEnCours = n.statutTraitement === 'EN_COURS_TRAITEMENT';

            return (
              <div
                key={n.id}
                className={`rounded-3xl p-5 sm:p-6 border transition-all shadow-sm flex flex-col justify-between relative overflow-hidden ${
                  n.estEpingle
                    ? 'bg-amber-50/70 border-amber-300 ring-2 ring-amber-400/40'
                    : isUrgent
                    ? 'bg-rose-50/60 border-rose-300'
                    : !n.isRead
                    ? 'bg-indigo-50/40 border-indigo-200 ring-1 ring-indigo-300'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Bandeau supérieur de la carte */}
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      {n.estEpingle && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-amber-500 text-slate-950 flex items-center gap-1 shadow-2xs">
                          <Pin className="w-3 h-3" /> Épinglé
                        </span>
                      )}

                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                        isUrgent
                          ? 'bg-rose-600 text-white animate-pulse'
                          : isStock
                          ? 'bg-orange-100 text-orange-900 border border-orange-200'
                          : isProd
                          ? 'bg-blue-100 text-blue-900 border border-blue-200'
                          : isDir
                          ? 'bg-purple-100 text-purple-900 border border-purple-200'
                          : 'bg-slate-100 text-slate-800'
                      }`}>
                        {n.type === 'annonce_direction' ? 'Directive Direction' : n.type}
                      </span>

                      {isAlerteProd && (
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                          isAlerteTraitee
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : isAlerteEnCours
                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                            : 'bg-rose-100 text-rose-900 border-rose-300'
                        }`}>
                          {isAlerteTraitee
                            ? '✅ Traitée — Débloqué'
                            : isAlerteEnCours
                            ? '⏳ En cours — Bloqué'
                            : '🚨 Alerte active — Bloqué'}
                        </span>
                      )}

                      {!n.isRead && (
                        <span className="w-2 h-2 rounded-full bg-indigo-600 animate-ping" title="Non lu" />
                      )}
                    </div>

                    {/* Actions d'administration */}
                    <div className="flex items-center gap-1">
                      {canPublish && (
                        <button
                          type="button"
                          onClick={() => handleToggleEpingle(n)}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            n.estEpingle ? 'bg-amber-200 text-amber-900' : 'text-slate-400 hover:bg-slate-100'
                          }`}
                          title={n.estEpingle ? 'Détacher' : 'Épingler en haut'}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isDirection && (
                        <button
                          type="button"
                          onClick={() => handleDeleteNotification(n.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Supprimer cette annonce"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Titre de l'annonce */}
                  <h4 className="text-base font-black text-slate-900 leading-snug">
                    {n.title}
                  </h4>

                  {/* Message de l'annonce */}
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed whitespace-pre-line">
                    {n.message}
                  </p>
                </div>

                {/* Bas de carte : Auteur, Date et Boutons d'Action Directe */}
                <div className="mt-4 pt-3.5 border-t border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-slate-500 text-[11px]">
                    <div className="w-6 h-6 rounded-lg bg-slate-200 text-slate-700 font-bold flex items-center justify-center text-[10px]">
                      {n.auteurNom ? n.auteurNom.slice(0, 2).toUpperCase() : 'US'}
                    </div>
                    <div>
                      <span className="font-bold text-slate-700 block leading-tight">
                        {n.auteurNom || 'Système Usine'}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {n.date ? (n.date.includes('T') ? n.date.slice(0, 10) : n.date) : ''}{n.heure ? ` à ${n.heure}` : ''}
                      </span>
                    </div>
                  </div>

                  {/* Boutons d'action contextuelle */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* Options obligatoires pour toute alerte production : Traiter / En cours de traitement */}
                    {isAlerteProd && !isAlerteTraitee && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await marquerAlerteEnCours(n, currentUser);
                          }}
                          disabled={isAlerteEnCours}
                          className={`px-3 py-1.5 rounded-xl font-black text-[11px] flex items-center gap-1.5 transition-all ${
                            isAlerteEnCours
                              ? 'bg-amber-100 text-amber-800 border border-amber-300 cursor-default'
                              : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm cursor-pointer active:scale-95'
                          }`}
                          title="Maintient le blocage de la production jusqu'au traitement complet"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>En cours de traitement</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await marquerAlerteTraitee(n, currentUser);
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] shadow-sm cursor-pointer transition-all active:scale-95 flex items-center gap-1.5"
                          title="Clôture l'alerte et débloque tous les processus de production suspendus"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Traiter</span>
                        </button>
                      </>
                    )}

                    {/* STRICT DIRECTIVE : Assistante valide via la liste groupée à cases à cocher */}
                    {isAssistante && isDemandeAttente && (
                      <button
                        type="button"
                        onClick={() => setShowBatchBesoinsModal({ open: true, notifId: n.id })}
                        className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] shadow-sm cursor-pointer transition-all active:scale-95 flex items-center gap-1.5"
                        title="Ouvrir la liste groupée à cocher et valider globalement"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Vérifier & Valider ({nbDemandesAttenteAssistante})</span>
                      </button>
                    )}

                    {isDemandeDejaTraitee && (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                        ✅ Déjà traitée
                      </span>
                    )}

                    {/* Pour la Direction ou autres rôles : affichage indicatif sans bouton d'approbation directe */}
                    {!isAssistante && isDemandeAttente && (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                        ⏳ Attente Assistante
                      </span>
                    )}

                    {/* Bouton direct pour le Magasinier : voir détails, statut & confirmer livraison sans quitter */}
                    {isMagasinier && (isBonValide || isStock || isDemandeAttente) && (
                      <button
                        type="button"
                        onClick={() => {
                          const matchedReq = findReqForNotif(n);
                          setMagasinierModal({ open: true, demandeId: matchedReq?.id || n.demandeId || null, notifId: n.id });
                        }}
                        className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-[11px] shadow-sm cursor-pointer transition-all active:scale-95 flex items-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isBonValide ? 'Détails & Livrer' : 'Voir détails & Statut'}</span>
                      </button>
                    )}

                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => handleMarkAsRead(n.id)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] transition-colors cursor-pointer"
                      >
                        Marquer lu
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          MODAL DE VÉRIFICATION PRÉALABLE AVANT VALIDATION (ASSISTANTE)
          ══════════════════════════════════════════════════════════════════ */}
      {previewData && (
        <div className="fixed inset-0 z-[750] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 my-8 space-y-5 animate-scaleUp">
            
            {/* Header du Modal */}
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-500 text-slate-950">
                      Rôle Assistante Exclusif
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-500">
                      {previewData.req?.numeroDemande || 'Demande de besoins'}
                    </span>
                  </div>
                  <h3 className="font-black text-base text-slate-900 mt-0.5">
                    Vérification de l'Expression des Besoins
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewData(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Contenu détaillé pour vérification */}
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-200/60">
                  <span className="text-slate-500 font-semibold">Émetteur / Demandeur :</span>
                  <span className="font-black text-slate-900 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-indigo-600" />
                    {previewData.req?.demandeurNom || 'Chef de Production'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Date & Heure :</span>
                    <span className="font-bold text-slate-800">
                      {previewData.req?.date || previewData.notif.date} {previewData.req?.heure ? `à ${previewData.req.heure}` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Ligne & Shift :</span>
                    <span className="font-bold text-slate-800">
                      {previewData.req?.ligneProduction || 'Ligne Shuliy 1'} • Shift {previewData.req?.shift || 'MATIN'}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between">
                  <div>
                    <span className="text-slate-500 text-[11px] block">Matière demandée :</span>
                    <span className="font-black text-sm text-slate-900">
                      {previewData.req?.mpNom || 'Papier Recyclé / Vieux Journaux'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500 text-[11px] block">Quantité requise :</span>
                    <span className="px-3 py-1 rounded-xl bg-indigo-600 text-white font-black text-sm inline-block shadow-xs">
                      {previewData.req?.quantiteKgDemandee || '—'} kg / L
                    </span>
                  </div>
                </div>

                {previewData.req?.motifBesoins && (
                  <div className="pt-2 border-t border-slate-200/60">
                    <span className="text-slate-500 text-[11px] block">Motif de la demande :</span>
                    <p className="text-xs text-slate-700 font-medium italic mt-0.5">
                      « {previewData.req.motifBesoins} »
                    </p>
                  </div>
                )}
              </div>

              {/* Message de rappel du protocole */}
              <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-[11px] text-amber-900 leading-relaxed">
                  <strong className="block font-bold">Directive Opérationnelle Usine :</strong>
                  Votre validation autorise formellement le <strong>Magasinier</strong> à déstocker physiquement les matières. Le Chef de Production ne peut pas valider lui-même cette fiche.
                </div>
              </div>

              {/* Zone motif de rejet si désaccord */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  En cas de rejet (Motif obligatoire) :
                </label>
                <input
                  type="text"
                  placeholder="Ex: Stock insuffisant, anomalie de dosage, attendre validation du Directeur..."
                  value={motifRejetModal}
                  onChange={e => setMotifRejetModal(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:border-rose-500"
                />
              </div>
            </div>

            {/* Actions du Modal */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPreviewData(null)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer order-3 sm:order-1"
              >
                Fermer sans valider
              </button>

              <div className="flex items-center gap-2 w-full sm:w-auto order-1 sm:order-2">
                <button
                  type="button"
                  onClick={handleRejeterModal}
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer transition-all active:scale-95"
                >
                  Rejeter
                </button>

                <button
                  type="button"
                  onClick={handleConfirmerValidationModal}
                  className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Valider & Autoriser Magasin</span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
      {showModalNewAnnonce && (
        <div className="fixed inset-0 z-[700] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 my-8 space-y-5 animate-scaleUp">
            
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-base text-slate-900">Publier une Annonce Usine</h3>
                  <p className="text-xs text-slate-500">Visible immédiatement sur tous les postes connectés</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModalNewAnnonce(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handlePublierAnnonce} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Titre de l'annonce / Directive *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Arrêt programmé samedi pour révision brûleur"
                  value={nouvelleAnnonce.title}
                  onChange={e => setNouvelleAnnonce(prev => ({ ...prev, title: e.target.value }))}
                  className="w-full text-xs font-bold p-3 rounded-xl border border-slate-300 bg-white focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Catégorie *</label>
                  <select
                    value={nouvelleAnnonce.type}
                    onChange={e => setNouvelleAnnonce(prev => ({ ...prev, type: e.target.value as any }))}
                    className="w-full text-xs font-semibold p-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="annonce_direction">📣 Directive de Direction</option>
                    <option value="production">⚙️ Production & Ligne Shuliy</option>
                    <option value="stock">📦 Magasin & Matières Premières</option>
                    <option value="finance">💰 Finance & Trésorerie</option>
                    <option value="urgent">🔴 Alerte Urgente Flash</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Priorité *</label>
                  <select
                    value={nouvelleAnnonce.priorite}
                    onChange={e => setNouvelleAnnonce(prev => ({ ...prev, priorite: e.target.value as any }))}
                    className="w-full text-xs font-semibold p-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="NORMALE">Normale (Information)</option>
                    <option value="HAUTE">Haute (Consigne d'équipe)</option>
                    <option value="URGENTE">Urgente (Action immédiate)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Message / Contenu détaillé de l'annonce *
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder="Précisez ici les consignes, les équipes concernées, les horaires ou les directives spécifiques..."
                  value={nouvelleAnnonce.message}
                  onChange={e => setNouvelleAnnonce(prev => ({ ...prev, message: e.target.value }))}
                  className="w-full text-xs font-medium p-3 rounded-xl border border-slate-300 bg-white resize-none focus:border-amber-500"
                />
              </div>

              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-2xl flex items-center justify-between">
                <div>
                  <span className="font-bold text-xs text-amber-950 block">Épingler en tête de liste</span>
                  <span className="text-[11px] text-amber-800">L'annonce restera toujours visible en haut du panneau pour tous</span>
                </div>
                <input
                  type="checkbox"
                  checked={nouvelleAnnonce.estEpingle}
                  onChange={e => setNouvelleAnnonce(prev => ({ ...prev, estEpingle: e.target.checked }))}
                  className="w-4 h-4 accent-amber-600 rounded cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModalNewAnnonce(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-md flex items-center gap-2 cursor-pointer active:scale-95"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Publier l'Annonce Officielle</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DemandeBesoinsModal
        isOpen={magasinierModal.open}
        onClose={() => setMagasinierModal({ open: false })}
        currentUser={currentUser}
        targetDemandeId={magasinierModal.demandeId}
        targetNotifId={magasinierModal.notifId}
      />

      <DemandeBesoinsModal
        isOpen={showBatchBesoinsModal.open}
        onClose={() => setShowBatchBesoinsModal({ open: false })}
        currentUser={currentUser}
        targetNotifId={showBatchBesoinsModal.notifId}
      />

    </div>
  );
};

