import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { 
  AlveoleProduct, CommercialExitVoucher, CommercialReturnVoucher, User as UserType
} from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { ExportPdfButton } from '../../components/common/ExportPdfButton';
import { exportStockPdf, exportCommercialExitVoucherPdf } from '../../services/pdfExport';
import { PrintConfirmModal } from '../../components/common/PrintConfirmModal';
import { 
  PackageCheck, Boxes, Truck, RotateCcw, Plus, Search, 
  DollarSign, CheckCircle2, AlertTriangle, Layers, Calendar, 
  User, ShieldCheck, ArrowRight, CornerDownRight, Check, X, FileText,
  Clock, Lock, ShieldAlert, Award, Printer
} from 'lucide-react';

interface StockProduitsFinisModuleProps {
  currentUser?: UserType | null;
}

export const StockProduitsFinisModule: React.FC<StockProduitsFinisModuleProps> = ({ currentUser }) => {
  const { currentTheme } = useTheme();

  // ─── Données réactives Dexie ──────────────────────────────────────────────
  const products = useLiveQuery(() => db.alveoleProducts.toArray()) || [];
  const exitVouchers = useLiveQuery(() => db.commercialExitVouchers.orderBy('date').reverse().toArray()) || [];
  const returnVouchers = useLiveQuery(() => db.commercialReturnVouchers.orderBy('date').reverse().toArray()) || [];
  const invoices = useLiveQuery(() => db.invoices.toArray()) || [];
  const shifts = useLiveQuery(() => db.productionShifts.toArray()) || [];

  // ─── Contrôle d'accès par rôle (Matrice CDC) ──────────────────────────────
  const isAuditeur = currentUser?.role === 'CONTROLEUR_AUDITEUR';
  const isCommercial = currentUser?.role === 'COMMERCIAL';
  const isRespProduction = currentUser?.role === 'RESPONSABLE_PRODUCTION';
  const isRespStock = currentUser?.role === 'RESPONSABLE_STOCK';
  const isRespCommercial = currentUser?.role === 'RESPONSABLE_COMMERCIAL';
  const isDirecteur = currentUser?.role === 'DIRECTEUR_USINE' || currentUser?.role === 'SUPER_ADMIN';
  const isReadOnly = isAuditeur;
  const canEmitDemandeSortie = !isReadOnly && (isDirecteur || isRespStock || isRespProduction || isRespCommercial);
  const canApproveDirection = isDirecteur;
  const canReceptionnerRetour = !isReadOnly && (isDirecteur || isRespStock);

  // ─── Navigation sous-onglets ──────────────────────────────────────────────
  type TabType = 'STOCK_USINE' | 'DEMANDES_SORTIES' | 'PAR_COMMERCIAL' | 'RETOURS_INVENDUS' | 'HISTORIQUE_SORTIES';
  const [activeTab, setActiveTab] = useState<TabType>('STOCK_USINE');
  const [searchTerm, setSearchTerm] = useState('');

  // ─── Modals d'actions ─────────────────────────────────────────────────────
  const [showExitModal, setShowExitModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [selectedReturnForDecision, setSelectedReturnForDecision] = useState<CommercialReturnVoucher | null>(null);
  const [pendingPrintVoucher, setPendingPrintVoucher] = useState<CommercialExitVoucher | null>(null);

  // Formulaire Demande de Bon de Sortie Commercial (par Chef d'Équipe / Magasinier)
  const [exitForm, setExitForm] = useState({
    commercialId: '',
    commercialNom: '',
    produitId: 'prod-alv-30-std',
    produitNom: 'Plateau 30 Œufs Standard (Gris)',
    quantiteLots: 0, // fardeaux de 100
    destinationZone: '',
    magasinierNom: currentUser?.name || '',
    vehiculeImmatriculation: '',
    observations: ''
  });

  // Formulaire Bon de Retour Invendus
  const [returnForm, setReturnForm] = useState({
    commercialId: '',
    commercialNom: '',
    produitId: 'prod-alv-30-std',
    produitNom: 'Plateau 30 Œufs Standard (Gris)',
    quantiteLots: 0, // fardeaux
    motif: 'Invendus fin de tournée',
    decision: 'ACCEPTE_CONFORME' as 'ACCEPTE_CONFORME' | 'ACCEPTE_SOUS_RESERVE' | 'NON_CONFORME_RECYCLE' | 'REFUSE',
    magasinierNom: currentUser?.name || '',
    observations: ''
  });

  // ─── Calculs Industriels & KPIs ───────────────────────────────────────────
  const totalFardeauxUsine = products.reduce((sum, p) => sum + (p.stockFardeaux || 0), 0);
  const totalAlveolesUsine = products.reduce((sum, p) => sum + (p.stockTotalUnites || 0), 0);
  const valorisationPF = products.reduce((sum, p) => sum + (p.stockTotalUnites * p.prixUnitaireFCFA), 0);

  // Demandes de sorties en attente de la direction
  const demandesEnAttenteDirection = exitVouchers.filter(v => v.statut === 'EN_ATTENTE_VALIDATION_DIRECTION');
  const sortiesValidees = exitVouchers.filter(v => v.statut === 'VALIDE' || v.statut === 'REMIS');

  // Synthèse par commercial (uniquement sur les sorties réellement validées par la direction)
  const commercialsMap: Record<string, { nom: string; lotsSortis: number; lotsRetournes: number; lotsVendus: number; soldeActuelLots: number }> = {};

  sortiesValidees.forEach(v => {
    if (!commercialsMap[v.commercialNom]) {
      commercialsMap[v.commercialNom] = { nom: v.commercialNom, lotsSortis: 0, lotsRetournes: 0, lotsVendus: 0, soldeActuelLots: 0 };
    }
    commercialsMap[v.commercialNom].lotsSortis += v.quantiteLots;
  });

  returnVouchers.forEach(r => {
    if (commercialsMap[r.commercialNom]) {
      commercialsMap[r.commercialNom].lotsRetournes += r.quantiteLots;
    }
  });

  invoices.forEach(inv => {
    const com = (inv as any).commercialNom || 'Ibrahima Ndiaye';
    if (commercialsMap[com]) {
      const lotsVendus = inv.articles.reduce((sum, item) => sum + (item.fardeaux || Math.floor((item.quantiteUnites || 0) / 100)), 0);
      commercialsMap[com].lotsVendus += lotsVendus;
    }
  });

  Object.values(commercialsMap).forEach(com => {
    com.soldeActuelLots = Math.max(0, com.lotsSortis - com.lotsRetournes - com.lotsVendus);
  });

  const totalLotsDetenusCommerciaux = Object.values(commercialsMap).reduce((sum, c) => sum + c.soldeActuelLots, 0);

  // Retours en attente
  const retoursEnAttente = returnVouchers.filter(r => r.statut === 'EN_ATTENTE_CONTROLE');

  // ─── 1. CRÉATION D'UNE DEMANDE DE SORTIE (PAR CHEF D'ÉQUIPE / MAGASINIER) ───
  // Note : Le chef d'équipe NE PEUT PAS valider la sortie. Il émet la demande.
  const handleCreateExitVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find(p => p.id === exitForm.produitId) || products[0];
    const quantiteLots = Number(exitForm.quantiteLots);
    const quantiteUnites = quantiteLots * (prod?.quantiteParFardeau || 100);

    if (prod && prod.stockFardeaux < quantiteLots) {
      alert(`⚠️ Stock physique insuffisant en magasin : seulement ${prod.stockFardeaux} fardeaux disponibles.`);
      return;
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const voucherId = `BS-${Date.now()}`;
    const voucherNum = `DMD-${todayStr.replace(/-/g, '')}-${Math.floor(10 + Math.random() * 90)}`;
    const demandeurNom = currentUser?.name || exitForm.magasinierNom;
    const demandeurRole = currentUser?.role || 'RESPONSABLE_PRODUCTION';

    const newVoucher: CommercialExitVoucher = {
      id: voucherId,
      numeroBon: voucherNum,
      date: todayStr,
      heure: new Date().toTimeString().slice(0, 5),
      commercialId: exitForm.commercialId,
      commercialNom: exitForm.commercialNom,
      produitId: prod.id,
      produitNom: prod.nom,
      quantiteLots: quantiteLots,
      quantiteUnites: quantiteUnites,
      destinationZone: exitForm.destinationZone,
      magasinierNom: demandeurNom,
      demandeurNom,
      demandeurRole,
      vehiculeImmatriculation: exitForm.vehiculeImmatriculation,
      statut: 'EN_ATTENTE_VALIDATION_DIRECTION', // En attente obligatoire de la Direction
      observations: exitForm.observations
    };

    // On enregistre la demande SANS décrémenter le stock (règle stricte)
    await db.commercialExitVouchers.add(newVoucher);

    // Audit Log de la demande
    await db.auditLogs.add({
      id: `audit-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: demandeurNom,
      userRole: demandeurRole as any,
      action: 'CREATION_DEMANDE_SORTIE_PF',
      entite: 'STOCK_PRODUITS_FINIS',
      description: `Demande de sortie ${voucherNum} émise par ${demandeurNom} pour ${exitForm.commercialNom} (${quantiteLots} fardeaux). En attente d'approbation exclusive de la Direction.`
    });

    // Notification à l'attention de la Direction
    await db.notifications.add({
      id: `notif-${Date.now()}`,
      type: 'stock',
      title: '📦 Demande de Sortie Produits Finis en Attente',
      message: `${demandeurNom} a émis une demande de sortie de ${quantiteLots} fardeaux (${prod.nom}) pour ${exitForm.commercialNom}. Validation requise.`,
      date: new Date().toISOString(),
      isRead: false
    });

    setShowExitModal(false);
    setPendingPrintVoucher(newVoucher);
  };

  // ─── 2. VALIDATION EXCLUSIVE DE LA SORTIE PAR LA DIRECTION (CHEF D'ENTREPRISE) ─
  const handleApproveExitVoucher = async (voucher: CommercialExitVoucher) => {
    const prod = products.find(p => p.id === voucher.produitId);

    if (!prod || prod.stockFardeaux < voucher.quantiteLots) {
      alert(`⚠️ Erreur : Le stock actuel (${prod?.stockFardeaux || 0} fardeaux) est insuffisant pour honorer cette demande de ${voucher.quantiteLots} fardeaux.`);
      return;
    }

    if (!window.confirm(`Confirmez-vous en tant que Chef d'Entreprise / Direction la sortie physique de ${voucher.quantiteLots} fardeaux (${voucher.quantiteUnites} alvéoles) pour ${voucher.commercialNom} ?`)) {
      return;
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const approbateur = currentUser?.name || 'Chef d\'Entreprise (Direction Usine)';

    // 1. Décrémenter le stock réel en magasin
    await db.alveoleProducts.update(prod.id, {
      stockFardeaux: Math.max(0, prod.stockFardeaux - voucher.quantiteLots),
      stockTotalUnites: Math.max(0, prod.stockTotalUnites - voucher.quantiteUnites)
    });

    // 2. Mouvement de stock officiel
    await db.stockMovements.add({
      id: `mvt-pf-${Date.now()}`,
      date: todayStr,
      type: 'SORTIE_COMMERCIALE',
      articleType: 'PRODUIT_FINI',
      articleId: prod.id,
      articleNom: prod.nom,
      quantite: voucher.quantiteLots,
      unite: 'Fardeau (100)',
      responsable: approbateur,
      motif: `Sortie autorisée par la Direction pour ${voucher.commercialNom} (Réf: ${voucher.numeroBon})`
    });

    // 3. Mettre à jour le bon de sortie avec signature Direction
    await db.commercialExitVouchers.update(voucher.id, {
      statut: 'VALIDE',
      valideParDirection: approbateur,
      dateValidationDirection: todayStr,
      heureValidationDirection: new Date().toTimeString().slice(0, 5)
    });

    // 4. Audit Log
    await db.auditLogs.add({
      id: `audit-approb-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: approbateur,
      userRole: 'DIRECTEUR_USINE',
      action: 'APPROBATION_SORTIE_STOCK_DIRECTION',
      entite: 'STOCK_PRODUITS_FINIS',
      description: `La Direction (${approbateur}) a approuvé la sortie ${voucher.numeroBon} : ${voucher.quantiteLots} fardeaux sortis du magasin et confiés à ${voucher.commercialNom}.`
    });

    // 5. Notification
    await db.notifications.add({
      id: `notif-app-${Date.now()}`,
      type: 'stock',
      title: '🟢 Sortie Produits Finis Validée par la Direction',
      message: `La sortie de ${voucher.quantiteLots} fardeaux (${voucher.numeroBon}) a été validée par la Direction. Le déstockage physique est effectif.`,
      date: new Date().toISOString(),
      isRead: false
    });

    const approvedVoucher: CommercialExitVoucher = {
      ...voucher,
      statut: 'VALIDE',
      valideParDirection: approbateur,
      dateValidationDirection: todayStr,
      heureValidationDirection: new Date().toTimeString().slice(0, 5)
    };

    setPendingPrintVoucher(approvedVoucher);
  };

  // ─── 3. REFUS DE LA DEMANDE PAR LA DIRECTION ──────────────────────────────
  const handleRejectExitVoucher = async (voucher: CommercialExitVoucher) => {
    const motif = prompt('Veuillez préciser le motif de refus de cette demande de sortie :');
    if (motif === null) return; // Annulé

    const approbateur = currentUser?.name || 'Chef d\'Entreprise (Direction Usine)';

    await db.commercialExitVouchers.update(voucher.id, {
      statut: 'REJETE',
      valideParDirection: approbateur,
      dateValidationDirection: new Date().toISOString().split('T')[0],
      motifRefusDirection: motif || 'Refusé par la Direction Générale'
    });

    await db.auditLogs.add({
      id: `audit-refus-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: approbateur,
      userRole: 'DIRECTEUR_USINE',
      action: 'REFUS_SORTIE_STOCK_DIRECTION',
      entite: 'STOCK_PRODUITS_FINIS',
      description: `Refus par la Direction (${approbateur}) de la demande ${voucher.numeroBon}. Motif : ${motif || 'Non spécifié'}.`
    });

    alert(`❌ Demande de sortie N° ${voucher.numeroBon} refusée.`);
  };

  // ─── 4. GESTION DES RETOURS INVENDUS ───────────────────────────────────────
  const handleCreateReturnVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find(p => p.id === returnForm.produitId) || products[0];
    const quantiteLots = Number(returnForm.quantiteLots);
    const quantiteUnites = quantiteLots * (prod?.quantiteParFardeau || 100);
    const todayStr = new Date().toISOString().split('T')[0];
    const returnId = `RET-${Date.now()}`;
    const returnNum = `BRC-${todayStr.replace(/-/g, '')}-${Math.floor(10 + Math.random() * 90)}`;

    const newReturn: CommercialReturnVoucher = {
      id: returnId,
      numeroRetour: returnNum,
      date: todayStr,
      heure: new Date().toTimeString().slice(0, 5),
      commercialId: returnForm.commercialId,
      commercialNom: returnForm.commercialNom,
      produitId: prod.id,
      produitNom: prod.nom,
      quantiteLots: quantiteLots,
      quantiteUnites: quantiteUnites,
      motif: returnForm.motif,
      decision: returnForm.decision,
      statut: returnForm.decision === 'ACCEPTE_SOUS_RESERVE' ? 'EN_ATTENTE_CONTROLE' : 'TRAITE',
      dateTraitement: todayStr,
      magasinierNom: returnForm.magasinierNom,
      observations: returnForm.observations
    };

    await db.commercialReturnVouchers.add(newReturn);

    // Si accepté conforme, on réintègre immédiatement en stock magasin
    if (returnForm.decision === 'ACCEPTE_CONFORME' && prod) {
      await db.alveoleProducts.update(prod.id, {
        stockFardeaux: prod.stockFardeaux + quantiteLots,
        stockTotalUnites: prod.stockTotalUnites + quantiteUnites
      });

      await db.stockMovements.add({
        id: `mvt-ret-${Date.now()}`,
        date: todayStr,
        type: 'RETOUR_INVENDU_CONFORME',
        articleType: 'PRODUIT_FINI',
        articleId: prod.id,
        articleNom: prod.nom,
        quantite: quantiteLots,
        unite: 'Fardeau (100)',
        responsable: returnForm.magasinierNom,
        motif: `Réintégration invendus conformes de ${returnForm.commercialNom} (${returnNum})`
      });
    }

    setShowReturnModal(false);
    alert(`✅ Retour invendu N° ${returnNum} enregistré avec succès !`);
  };

  const handleValidateReturnDecision = async (returnVoucher: CommercialReturnVoucher, decision: 'ACCEPTE_CONFORME' | 'NON_CONFORME_RECYCLE') => {
    const prod = products.find(p => p.id === returnVoucher.produitId) || products[0];
    
    await db.commercialReturnVouchers.update(returnVoucher.id, {
      decision: decision,
      statut: 'TRAITE',
      dateTraitement: new Date().toISOString().split('T')[0]
    });

    if (decision === 'ACCEPTE_CONFORME' && prod) {
      await db.alveoleProducts.update(prod.id, {
        stockFardeaux: prod.stockFardeaux + returnVoucher.quantiteLots,
        stockTotalUnites: prod.stockTotalUnites + (returnVoucher.quantiteUnites || (returnVoucher.quantiteLots * 100))
      });
      await db.stockMovements.add({
        id: `mvt-ret-${Date.now()}`,
        date: new Date().toISOString().split('T')[0],
        type: 'RETOUR_INVENDU_CONFORME',
        articleType: 'PRODUIT_FINI',
        articleId: prod.id,
        articleNom: prod.nom,
        quantite: returnVoucher.quantiteLots,
        unite: 'Fardeau (100)',
        responsable: 'Magasinier Usine',
        motif: `Validation retour conforme ${returnVoucher.numeroRetour}`
      });
    } else if (decision === 'NON_CONFORME_RECYCLE') {
      await db.stockMovements.add({
        id: `mvt-ret-rebut-${Date.now()}`,
        date: new Date().toISOString().split('T')[0],
        type: 'AJUSTEMENT_INVENTAIRE',
        articleType: 'PRODUIT_FINI',
        articleId: prod?.id || 'prod-alv-30-std',
        articleNom: prod?.nom || 'Plateau 30 Œufs',
        quantite: returnVoucher.quantiteLots,
        unite: 'Fardeau (100)',
        responsable: 'Contrôleur Qualité',
        motif: `Déclassement retour ${returnVoucher.numeroRetour} vers pulpeur recyclage`
      });
    }

    setSelectedReturnForDecision(null);
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-md">
            <PackageCheck className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Stock Produits Finis Usine
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
                Alvéoles 30 Œufs
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Magasin central • Fardeaux ficelés (100 u) • Demandes de sortie soumises à la validation du Chef d'Entreprise
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isReadOnly && (
            <span className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-600 font-bold text-xs flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              Mode Lecture Seule
            </span>
          )}

          {canReceptionnerRetour && (
            <button
              onClick={() => setShowReturnModal(true)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-purple-600" />
              Réceptionner Retour Invendus
            </button>
          )}

          {canEmitDemandeSortie && (
            <button
              onClick={() => setShowExitModal(true)}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              + Émettre Demande de Sortie
            </button>
          )}
        </div>
      </div>

      {/* ── BANDEAU ALERTE DIRECTION SI DEMANDES EN ATTENTE ─────────────── */}
      {demandesEnAttenteDirection.length > 0 && (
        <div className="bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 p-5 rounded-3xl text-white shadow-lg border border-amber-400 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-pulse">
          <div className="flex items-center gap-3">
            <span className="p-3 bg-white/20 rounded-2xl text-white shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </span>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider bg-slate-950/40 px-2.5 py-0.5 rounded-full">
                Validation Direction Obligatoire
              </span>
              <h3 className="text-base font-black text-white mt-0.5">
                {demandesEnAttenteDirection.length} Demande{demandesEnAttenteDirection.length > 1 ? 's' : ''} de Sortie en Attente d'Approbation par le Chef d'Entreprise
              </h3>
              <p className="text-xs text-amber-100 mt-0.5">
                Le chef d'équipe ne peut pas autoriser la sortie. Seule la Direction a le pouvoir de débloquer le stock.
              </p>
            </div>
          </div>

          <button
            onClick={() => setActiveTab('DEMANDES_SORTIES')}
            className="px-4 py-2.5 bg-slate-950 hover:bg-slate-900 text-amber-300 rounded-xl text-xs font-black shadow-md shrink-0 flex items-center gap-2 cursor-pointer"
          >
            <span>Consulter & Valider ({demandesEnAttenteDirection.length})</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ── 4 Cartouches Synthèse Industrielle ────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Total Stock Usine */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              Stock Magasin Usine
            </span>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {totalFardeauxUsine.toLocaleString()} <span className="text-xs font-bold text-slate-500">fardeaux</span>
            </div>
            <span className="text-[11px] text-emerald-700 font-bold block mt-0.5">
              = {totalAlveolesUsine.toLocaleString()} alvéoles prêtes
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-600">
            <Boxes className="w-6 h-6" />
          </div>
        </div>

        {/* Demandes en Attente Direction */}
        <div 
          onClick={() => setActiveTab('DEMANDES_SORTIES')}
          className={`p-5 rounded-3xl border shadow-sm flex items-center justify-between cursor-pointer transition-all ${
            demandesEnAttenteDirection.length > 0 
              ? 'bg-amber-50/70 border-amber-300 ring-2 ring-amber-300' 
              : 'bg-white border-slate-200'
          }`}
        >
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              En Attente Validation Direction
            </span>
            <div className={`text-2xl font-black mt-1 ${demandesEnAttenteDirection.length > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
              {demandesEnAttenteDirection.length} <span className="text-xs font-bold text-slate-500">demandes</span>
            </div>
            <span className="text-[11px] text-amber-700 font-bold block mt-0.5">
              {demandesEnAttenteDirection.reduce((acc, v) => acc + v.quantiteLots, 0)} fardeaux à autoriser
            </span>
          </div>
          <div className={`p-3 rounded-2xl ${demandesEnAttenteDirection.length > 0 ? 'bg-amber-200/80 text-amber-800' : 'bg-slate-100 text-slate-500'}`}>
            <Clock className="w-6 h-6" />
          </div>
        </div>

        {/* Stock Détenu par les Commerciaux */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              Confié aux Commerciaux
            </span>
            <div className="text-2xl font-black text-indigo-700 mt-1">
              {totalLotsDetenusCommerciaux.toLocaleString()} <span className="text-xs font-bold text-slate-500">fardeaux</span>
            </div>
            <span className="text-[11px] text-indigo-600 font-bold block mt-0.5">
              En tournées ({totalLotsDetenusCommerciaux * 100} alv.)
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-indigo-50 text-indigo-600">
            <Truck className="w-6 h-6" />
          </div>
        </div>

        {/* Valeur Financière Magasin (Masquée au Chef de Production) */}
        {!isRespProduction && (
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Valorisation Stock PF
              </span>
              <div className="text-xl font-black text-emerald-800 mt-1">
                {valorisationPF.toLocaleString()} <span className="text-xs font-bold text-slate-500">FCFA</span>
              </div>
              <span className="text-[11px] text-slate-500 font-bold block mt-0.5">
                Au tarif conventionnel usine
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-700">
              <DollarSign className="w-6 h-6" />
            </div>
          </div>
        )}

      </div>

      {/* ── Barre d'onglets de navigation ───────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('STOCK_USINE')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === 'STOCK_USINE'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Boxes className="w-4 h-4 text-amber-400" />
          Stock Magasin Usine
        </button>

        <button
          onClick={() => setActiveTab('DEMANDES_SORTIES')}
          className={`relative flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === 'DEMANDES_SORTIES'
              ? 'bg-amber-600 text-white shadow-md ring-2 ring-amber-300'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-amber-300" />
          <span>Demandes en Attente Direction</span>
          {demandesEnAttenteDirection.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white animate-pulse">
              {demandesEnAttenteDirection.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('PAR_COMMERCIAL')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === 'PAR_COMMERCIAL'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <User className="w-4 h-4 text-purple-400" />
          Situation par Commercial
        </button>

        <button
          onClick={() => setActiveTab('RETOURS_INVENDUS')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === 'RETOURS_INVENDUS'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <RotateCcw className="w-4 h-4 text-blue-400" />
          Retours Invendus & Contrôle
        </button>

        <button
          onClick={() => setActiveTab('HISTORIQUE_SORTIES')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === 'HISTORIQUE_SORTIES'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <FileText className="w-4 h-4 text-emerald-400" />
          Historique des Sorties
        </button>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU 1 : CATALOGUE & ÉTAT DU STOCK MAGASIN
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'STOCK_USINE' && (
        <div className="space-y-4 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900">Catalogue des Produits Finis & État du Magasin</h3>
                <p className="text-xs text-slate-500">Unité de base : Fardeau de 100 alvéoles ficelé sous film</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-5">Réf & Format</th>
                    <th className="py-3 px-4">Désignation</th>
                    <th className="py-3 px-4 text-center">Fardeaux Disponibles</th>
                    <th className="py-3 px-4 text-center">Total Alvéoles</th>
                    {!isCommercial && !isRespProduction && <th className="py-3 px-4 text-right">Prix Unitaire</th>}
                    {!isCommercial && !isRespProduction && <th className="py-3 px-4 text-right">Valeur Stock</th>}
                    <th className="py-3 px-5 text-center">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map(p => {
                    const valeur = p.stockTotalUnites * p.prixUnitaireFCFA;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-5">
                          <span className="font-bold text-slate-900 font-mono">{p.reference}</span>
                          <div className="text-[10px] text-slate-400">30 Œufs</div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-800">
                          {p.nom}
                        </td>
                        <td className="py-3.5 px-4 text-center font-black text-indigo-700 text-sm">
                          {p.stockFardeaux} fardeaux
                        </td>
                        <td className="py-3.5 px-4 text-center font-black text-slate-900 text-sm">
                          {p.stockTotalUnites.toLocaleString()} alv.
                        </td>
                        {!isCommercial && !isRespProduction && (
                          <td className="py-3.5 px-4 text-right font-bold text-slate-700">
                            {p.prixUnitaireFCFA} FCFA / alv
                          </td>
                        )}
                        {!isCommercial && !isRespProduction && (
                          <td className="py-3.5 px-4 text-right font-black text-emerald-700">
                            {valeur.toLocaleString()} FCFA
                          </td>
                        )}
                        <td className="py-3.5 px-5 text-center">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                            p.stockFardeaux >= 50
                              ? 'bg-emerald-100 text-emerald-800'
                              : p.stockFardeaux > 10
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-red-100 text-red-800'
                          }`}>
                            {p.stockFardeaux >= 50 ? '✓ DISPONIBLE' : p.stockFardeaux > 10 ? '⚠️ SEUIL BAS' : '🔴 RUPTURE'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU 2 : NOUVEAU ONGLET - DEMANDES DE SORTIES EN ATTENTE DIRECTION
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'DEMANDES_SORTIES' && (
        <div className="space-y-4 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-amber-600" />
                  <h3 className="text-base font-black text-slate-900">
                    Workflow d'Autorisation de Sortie Produits Finis
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Règle d'entreprise : Le chef d'équipe soumet la demande. Seul le Chef d'Entreprise (Direction) a l'autorité légale pour valider la sortie et décrémenter le stock.
                </p>
              </div>

              <span className="px-3 py-1 rounded-full text-xs font-black bg-amber-100 text-amber-900 border border-amber-300">
                {demandesEnAttenteDirection.length} Demande{demandesEnAttenteDirection.length > 1 ? 's' : ''} en Instance
              </span>
            </div>

            {demandesEnAttenteDirection.length === 0 ? (
              <div className="py-12 text-center text-slate-400">
                <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-400 mb-2" />
                <p className="text-sm font-bold text-slate-700">Aucune demande de sortie en attente</p>
                <p className="text-xs text-slate-400 mt-0.5">Toutes les demandes ont été traitées par la Direction.</p>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                {demandesEnAttenteDirection.map(v => (
                  <div key={v.id} className="p-5 rounded-2xl border border-amber-300 bg-amber-50/40 shadow-sm flex flex-col justify-between space-y-4">
                    <div>
                      <div className="flex items-center justify-between pb-3 border-b border-amber-200">
                        <div>
                          <span className="font-mono text-xs font-black text-amber-950 block">
                            {v.numeroBon}
                          </span>
                          <span className="text-[10px] text-slate-500 font-medium">
                            Émise le {v.date} à {v.heure}
                          </span>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-200 text-amber-900">
                          ⏳ ATTENTE DIRECTION
                        </span>
                      </div>

                      <div className="mt-3 space-y-2 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Demandeur (Équipe) :</span>
                          <strong className="text-slate-800">{v.demandeurNom || v.magasinierNom}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Commercial Bénéficiaire :</span>
                          <strong className="text-indigo-900 font-bold">{v.commercialNom}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Produit Demandé :</span>
                          <strong className="text-slate-900">{v.produitNom}</strong>
                        </div>
                        <div className="flex justify-between items-center p-2 rounded-xl bg-white border border-amber-200 mt-1">
                          <span className="font-bold text-slate-600">Quantité Demandée :</span>
                          <span className="text-sm font-black text-amber-900 font-mono">
                            {v.quantiteLots} fardeaux ({v.quantiteUnites} alvéoles)
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Destination :</span>
                          <span className="text-slate-700 font-medium">{v.destinationZone}</span>
                        </div>
                        {v.observations && (
                          <div className="p-2 rounded-lg bg-slate-100 text-[11px] text-slate-600 italic">
                            « {v.observations} »
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-amber-200 flex items-center justify-end gap-2">
                      {canApproveDirection ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRejectExitVoucher(v)}
                            className="px-3 py-2 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Refuser</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleApproveExitVoucher(v)}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer"
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                            <span>Approuver & Valider la Sortie (Direction)</span>
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] font-bold text-amber-800 bg-amber-100 px-3 py-1.5 rounded-xl border border-amber-300 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-amber-700" />
                          Validation réservée à la Direction Usine
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU 3 : DÉTAIL PAR COMMERCIAL
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'PAR_COMMERCIAL' && (
        <div className="space-y-4 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900">Situation des Stocks Détenus par Commercial</h3>
              <p className="text-xs text-slate-500">Lots sortis validés par la Direction − Lots vendus facturés − Retours invendus enregistrés = Solde restant en camionnette</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-5">Commercial</th>
                    <th className="py-3 px-4 text-center">Lots Sortis (Validés Direction)</th>
                    <th className="py-3 px-4 text-center">Lots Facturés / Vendus</th>
                    <th className="py-3 px-4 text-center">Lots Retournés Usine</th>
                    <th className="py-3 px-4 text-center">Solde Détenu Actuel</th>
                    {!isRespProduction && <th className="py-3 px-4 text-right">Valeur Détenue (FCFA)</th>}
                    <th className="py-3 px-5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {Object.values(commercialsMap).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        Aucun mouvement commercial validé.
                      </td>
                    </tr>
                  ) : (
                    Object.values(commercialsMap).map(c => {
                      const valeurDetenue = c.soldeActuelLots * 100 * 37;
                      return (
                        <tr key={c.nom} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 px-5">
                            <div className="font-bold text-slate-900 flex items-center gap-2">
                              <User className="w-4 h-4 text-indigo-600" />
                              {c.nom}
                            </div>
                            <span className="text-[10px] text-slate-400">Commercial Terrain</span>
                          </td>
                          <td className="py-3.5 px-4 text-center font-bold text-slate-700">
                            {c.lotsSortis} fardeaux
                          </td>
                          <td className="py-3.5 px-4 text-center font-bold text-emerald-700">
                            {c.lotsVendus} fardeaux
                          </td>
                          <td className="py-3.5 px-4 text-center font-bold text-purple-700">
                            {c.lotsRetournes} fardeaux
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="px-3 py-1 rounded-full text-xs font-black bg-indigo-100 text-indigo-800">
                              {c.soldeActuelLots} fardeaux ({c.soldeActuelLots * 100} alv.)
                            </span>
                          </td>
                          {!isRespProduction && (
                            <td className="py-3.5 px-4 text-right font-black text-slate-900">
                              {valeurDetenue.toLocaleString()} FCFA
                            </td>
                          )}
                          <td className="py-3.5 px-5 text-center">
                            <button
                              onClick={() => {
                                setReturnForm(prev => ({ ...prev, commercialNom: c.nom }));
                                setShowReturnModal(true);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-purple-50 text-purple-700 hover:bg-purple-100 font-bold text-[11px] border border-purple-200 transition-colors cursor-pointer"
                            >
                              Retour Invendus →
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU 4 : RETOURS INVENDUS & CONTRÔLE QUALITÉ
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'RETOURS_INVENDUS' && (
        <div className="space-y-4 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900">Registre des Bons de Retour Invendus Commerciaux</h3>
                <p className="text-xs text-slate-500">Traçabilité du retour en magasin et affectation qualité (réintégration ou recyclage pulpeur)</p>
              </div>
              {canReceptionnerRetour && (
                <button
                  onClick={() => setShowReturnModal(true)}
                  className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Nouveau Bon de Retour
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-5">N° Bon & Date</th>
                    <th className="py-3 px-4">Commercial Émetteur</th>
                    <th className="py-3 px-4">Quantité Retournée</th>
                    <th className="py-3 px-4">Motif Déclaré</th>
                    <th className="py-3 px-4">Décision Qualité</th>
                    <th className="py-3 px-4 text-center">Statut</th>
                    <th className="py-3 px-5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {returnVouchers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        Aucun bon de retour invendus enregistré.
                      </td>
                    </tr>
                  ) : (
                    returnVouchers.map(r => (
                      <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-5">
                          <span className="font-bold text-slate-900 font-mono">{r.numeroRetour}</span>
                          <div className="text-[10px] text-slate-400">{r.date} à {r.heure}</div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-800">
                          {r.commercialNom}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-black text-purple-700 text-sm">{r.quantiteLots} fardeaux</span>
                          <div className="text-[10px] text-slate-400">= {r.quantiteLots * 100} alvéoles</div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate">
                          {r.motif}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.decision === 'ACCEPTE_CONFORME'
                              ? 'bg-emerald-100 text-emerald-800'
                              : r.decision === 'NON_CONFORME_RECYCLE'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-purple-100 text-purple-800'
                          }`}>
                            {r.decision === 'ACCEPTE_CONFORME' ? '✓ RÉINTÉGRÉ STOCK' : r.decision === 'NON_CONFORME_RECYCLE' ? '♻️ RECYCLÉ PULPEUR' : '⏳ SOUS RÉSERVE'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="font-bold text-[10px] text-slate-500">
                            {r.statut}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-center">
                          {r.statut === 'EN_ATTENTE_CONTROLE' ? (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={() => handleValidateReturnDecision(r, 'ACCEPTE_CONFORME')}
                                className="px-2 py-1 rounded bg-emerald-600 text-white font-bold text-[10px] hover:bg-emerald-500 cursor-pointer"
                                title="Accepter et remettre en stock"
                              >
                                Accepter
                              </button>
                              <button
                                onClick={() => handleValidateReturnDecision(r, 'NON_CONFORME_RECYCLE')}
                                className="px-2 py-1 rounded bg-amber-600 text-white font-bold text-[10px] hover:bg-amber-500 cursor-pointer"
                                title="Déclasser vers pulpeur"
                              >
                                Recycler
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[10px] font-bold">Clôturé</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU 5 : HISTORIQUE COMPLET DES SORTIES
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'HISTORIQUE_SORTIES' && (
        <div className="space-y-4 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900">Registre Historique des Bons de Sortie</h3>
                <p className="text-xs text-slate-500">Traçabilité complète des demandes, validations Direction et sorties physiques</p>
              </div>
              <button
                onClick={() => setShowExitModal(true)}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                + Nouvelle Demande de Sortie
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-5">N° Bon & Date</th>
                    <th className="py-3 px-4">Demandeur (Équipe)</th>
                    <th className="py-3 px-4">Commercial Bénéficiaire</th>
                    <th className="py-3 px-4">Quantité</th>
                    <th className="py-3 px-4">Validation Direction</th>
                    <th className="py-3 px-4 text-center">Statut</th>
                    <th className="py-3 px-4 text-right">Impression</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {exitVouchers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        Aucun bon de sortie enregistré.
                      </td>
                    </tr>
                  ) : (
                    exitVouchers.map(v => (
                      <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-5">
                          <span className="font-bold text-slate-900 font-mono">{v.numeroBon}</span>
                          <div className="text-[10px] text-slate-400">{v.date} à {v.heure}</div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-700">
                          {v.demandeurNom || v.magasinierNom}
                          <div className="text-[10px] text-slate-400">{v.demandeurRole || 'Chef d\'équipe'}</div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-indigo-900">
                          {v.commercialNom}
                          <div className="text-[10px] text-slate-400">{v.destinationZone}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-black text-slate-900 text-sm">{v.quantiteLots} fardeaux</span>
                          <div className="text-[10px] text-slate-400">= {v.quantiteUnites} alvéoles</div>
                        </td>
                        <td className="py-3.5 px-4">
                          {v.statut === 'VALIDE' ? (
                            <div className="text-emerald-700 font-bold">
                              ✓ {v.valideParDirection || 'Chef d\'Entreprise'}
                              <div className="text-[10px] text-slate-400">{v.dateValidationDirection} {v.heureValidationDirection}</div>
                            </div>
                          ) : v.statut === 'REJETE' ? (
                            <div className="text-rose-700 font-bold">
                              ✕ Refusé : {v.motifRefusDirection || 'Non accordé'}
                            </div>
                          ) : (
                            <span className="text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded text-[10px]">
                              ⏳ En attente validation
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                            v.statut === 'VALIDE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : v.statut === 'REJETE'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {v.statut === 'VALIDE' ? '✓ SORTIE VALIDÉE' : v.statut === 'REJETE' ? '✕ REFUSÉE' : '⏳ EN ATTENTE'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => exportCommercialExitVoucherPdf(v, currentTheme.hex)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-[10px] inline-flex items-center gap-1 border border-indigo-200 cursor-pointer shadow-xs transition-all"
                            title="Imprimer le bon de sortie A4"
                          >
                            <Printer className="w-3 h-3 text-indigo-600" />
                            <span>Bon A4</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL : ÉMISSION D'UNE DEMANDE DE SORTIE PRODUITS FINIS ───────── */}
      {showExitModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-600 text-white font-black">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Demande de Sortie Produits Finis</h3>
                  <p className="text-xs text-slate-500">Soumise à l'autorisation exclusive de la Direction</p>
                </div>
              </div>
              <button onClick={() => setShowExitModal(false)} className="text-slate-400 p-2 cursor-pointer font-bold">✕</button>
            </div>

            {/* Avertissement Règle d'entreprise */}
            <div className="mt-3 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>Règle de gouvernance industrielle :</strong>
                <p className="mt-0.5 text-[11px] text-amber-800">
                  Cette action crée une demande formelle. Le stock physique en magasin ne sera décrémenté qu'après validation expresse par le <strong>Chef d'Entreprise</strong>.
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateExitVoucher} className="mt-4 space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Commercial Bénéficiaire</label>
                <select
                  value={exitForm.commercialNom}
                  onChange={e => setExitForm({ ...exitForm, commercialNom: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                >
                  <option value="Ibrahima Ndiaye">Ibrahima Ndiaye (Dakar & Banlieue)</option>
                  <option value="Fatou Sow">Fatou Sow (Thiès & Mbour)</option>
                  <option value="Cheikh Diop">Cheikh Diop (Zones Avicoles Niayes)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Produit</label>
                  <select
                    value={exitForm.produitId}
                    onChange={e => setExitForm({ ...exitForm, produitId: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                  >
                    {products.map(p => (
                      <option key={p.id} value={p.id}>{p.nom} ({p.stockFardeaux} dispo)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Quantité (Fardeaux de 100)</label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={exitForm.quantiteLots}
                    onChange={e => setExitForm({ ...exitForm, quantiteLots: Number(e.target.value) })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                  <span className="text-[10px] text-indigo-600 block mt-0.5">
                    = {exitForm.quantiteLots * 100} alvéoles
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Zone de Destination</label>
                  <input
                    type="text"
                    value={exitForm.destinationZone}
                    onChange={e => setExitForm({ ...exitForm, destinationZone: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Véhicule Utilisé</label>
                  <input
                    type="text"
                    value={exitForm.vehiculeImmatriculation}
                    onChange={e => setExitForm({ ...exitForm, vehiculeImmatriculation: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Demandeur (Chef d'Équipe / Magasinier)</label>
                <input
                  type="text"
                  value={exitForm.magasinierNom}
                  onChange={e => setExitForm({ ...exitForm, magasinierNom: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Observations / Motif de la sortie</label>
                <input
                  type="text"
                  value={exitForm.observations}
                  onChange={e => setExitForm({ ...exitForm, observations: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                />
              </div>

              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-end gap-2 z-20 mt-auto">
                <button
                  type="button"
                  onClick={() => setShowExitModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs shadow-md cursor-pointer"
                >
                  Transmettre la Demande à la Direction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL : RÉCEPTION RETOUR INVENDUS ─────────────────────────────── */}
      {showReturnModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-purple-600 text-white font-black">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Bon de Retour Invendus Commercial</h3>
                  <p className="text-xs text-slate-500">Réintégration en magasin après inspection</p>
                </div>
              </div>
              <button onClick={() => setShowReturnModal(false)} className="text-slate-400 p-2 cursor-pointer font-bold">✕</button>
            </div>

            <form onSubmit={handleCreateReturnVoucher} className="mt-4 space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Commercial Émetteur</label>
                <select
                  value={returnForm.commercialNom}
                  onChange={e => setReturnForm({ ...returnForm, commercialNom: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                >
                  <option value="Ibrahima Ndiaye">Ibrahima Ndiaye</option>
                  <option value="Fatou Sow">Fatou Sow</option>
                  <option value="Cheikh Diop">Cheikh Diop</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Produit Retourné</label>
                  <select
                    value={returnForm.produitId}
                    onChange={e => setReturnForm({ ...returnForm, produitId: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                  >
                    {products.map(p => (
                      <option key={p.id} value={p.id}>{p.nom}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Quantité (Fardeaux)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={returnForm.quantiteLots}
                    onChange={e => setReturnForm({ ...returnForm, quantiteLots: Number(e.target.value) })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                  <span className="text-[10px] text-purple-600 block mt-0.5">
                    = {returnForm.quantiteLots * 100} alvéoles
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Décision Qualité Immédiate</label>
                <select
                  value={returnForm.decision}
                  onChange={e => setReturnForm({ ...returnForm, decision: e.target.value as any })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                >
                  <option value="ACCEPTE_CONFORME">✓ Conforme & Intact (Réintégration immédiate en stock)</option>
                  <option value="ACCEPTE_SOUS_RESERVE">⏳ En attente de contrôle qualité approfondi</option>
                  <option value="NON_CONFORME_RECYCLE">♻️ Non conforme / Déformé (Déclassement vers pulpeur)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Motif du Retour</label>
                <input
                  type="text"
                  value={returnForm.motif}
                  onChange={e => setReturnForm({ ...returnForm, motif: e.target.value })}
                  placeholder="Ex: Invendus de fin de tournée, alvéoles intactes"
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                  required
                />
              </div>

              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-end gap-2 z-20 mt-auto">
                <button
                  type="button"
                  onClick={() => setShowReturnModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shadow-md cursor-pointer"
                >
                  Enregistrer le Retour
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de confirmation d'impression — Demande / Bon de Sortie Produits Finis */}
      <PrintConfirmModal
        isOpen={!!pendingPrintVoucher}
        title={pendingPrintVoucher?.statut === 'VALIDE' ? "Bon de Sortie Validé par la Direction" : "Demande de Sortie Enregistrée"}
        subtitle={pendingPrintVoucher?.statut === 'VALIDE' ? "Le déstockage des produits finis a été validé et acté." : "La demande de sortie commerciale a été soumise à la Direction pour approbation."}
        reference={pendingPrintVoucher?.numeroBon}
        dateHeure={pendingPrintVoucher ? `${pendingPrintVoucher.date} à ${pendingPrintVoucher.heure || '—'}` : undefined}
        details={pendingPrintVoucher ? `${pendingPrintVoucher.quantiteLots} fardeaux (${pendingPrintVoucher.quantiteUnites} alvéoles) de ${pendingPrintVoucher.produitNom} pour ${pendingPrintVoucher.commercialNom}` : undefined}
        onPrint={() => pendingPrintVoucher && exportCommercialExitVoucherPdf(pendingPrintVoucher, currentTheme.hex)}
        onClose={() => setPendingPrintVoucher(null)}
        printButtonText="Imprimer le Bon de Sortie A4"
      />

    </div>
  );
};
