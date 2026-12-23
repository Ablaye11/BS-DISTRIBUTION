import React, { useState, useMemo, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, syncOfficialAdditives } from '../../db/database';
import { 
  RawMaterialStock, RawMaterialReceptionVoucher, RejectedRawMaterialRecord,
  StockMovement, IntrantStockMovement, MaterialExitRequest, ShiftType, AuditLog,
  WaterRecyclingCycleRecord, User as UserType
} from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { ExportPdfButton } from '../../components/common/ExportPdfButton';
import { DemandesBesoinsWorkflowPanel } from '../../components/common/DemandesBesoinsWorkflowPanel';
import { 
  exportStockPdf, 
  exportReceptionPdf, 
  exportBonSortieProductionPdf,
  exportWaterRecyclingCyclePdf,
  exportAuditLogPdf,
  exportAuditRegisterPdf,
  exportStockMovementPdf,
  exportStockMovementsJournalPdf,
  exportUnifiedMovementsJournalPdf,
  exportIntrantStockMovementPdf,
  formatPdfDate
} from '../../services/pdfExport';
import { PrintConfirmModal } from '../../components/common/PrintConfirmModal';
import { 
  Boxes, Plus, Minus, Search, Filter, Truck, CheckCircle2, 
  AlertTriangle, DollarSign, RotateCcw, Clock, Calendar, User as UserIcon, 
  Layers, Scale, Building, FileText, ChevronDown, Check, X, 
  ShieldAlert, Droplets, Sparkles, History, ArrowRight, CornerDownRight, 
  Scissors, Info, AlertOctagon, HelpCircle, Package, ArrowDownRight, ArrowUpRight,
  MapPin, Phone, Car, Compass, Crosshair, ExternalLink, Printer, Download, CheckSquare,
  LayoutDashboard, ShieldCheck, Activity, BarChart3, Eye, ArrowUp, ArrowDown, Lock,
  Bell
} from 'lucide-react';

interface StockMatieresPremieresAdditifsModuleProps {
  currentUser?: UserType | null;
}

export const StockMatieresPremieresAdditifsModule: React.FC<StockMatieresPremieresAdditifsModuleProps> = ({ currentUser }) => {
  const { currentTheme } = useTheme();
  // ── Droits selon rôle ─────────────────────────────────────────────────────
  const isAuditeur        = currentUser?.role === 'CONTROLEUR_AUDITEUR';
  const isRespCommercial  = currentUser?.role === 'RESPONSABLE_COMMERCIAL';
  // Lecture seule : Auditeur et Resp. Commercial (voit les stocks MP mais ne saisit pas)
  const isReadOnly        = isAuditeur || isRespCommercial;

  // Rôles du workflow Expression des Besoins
  const isAssistante      = currentUser?.role === 'ASSISTANTE';
  const isMagasinier      = currentUser?.role === 'MAGASINIER';
  // Si le rôle est Assistante ou Magasinier, on affiche d'abord le workflow
  const isWorkflowRole    = isAssistante || isMagasinier;

  // Synchronisation automatique et auto-nettoyage des 6 additifs officiels
  useEffect(() => {
    syncOfficialAdditives();
  }, []);

  // ─── Données réactives Dexie ──────────────────────────────────────────────
  const rawMaterials = useLiveQuery(() => db.rawMaterials.toArray()) || [];
  const receptions = useLiveQuery(() => db.rawMaterialReceptions.orderBy('date').reverse().toArray()) || [];
  const rejectedMaterials = useLiveQuery(() => db.rejectedRawMaterials.orderBy('date').reverse().toArray()) || [];
  const movements = useLiveQuery(() => db.stockMovements.orderBy('date').reverse().limit(150).toArray()) || [];
  const intrantMovements = useLiveQuery(() => db.intrantMovements.orderBy('date').reverse().limit(150).toArray()) || [];
  const materialExitRequests = useLiveQuery(() => db.materialExitRequests.orderBy('date').reverse().toArray()) || [];
  const allAuditLogs = useLiveQuery(() => db.auditLogs.orderBy('timestamp').reverse().limit(300).toArray()) || [];
  const factorySettings = useLiveQuery(() => db.factorySettings.toCollection().first());

  // ─── Navigation Principale : Vue d'ensemble Globale / Matière Première / Additifs ─
  type MainSectionType = 'VUE_GLOBALE' | 'MATIERE_PREMIERE' | 'ADDITIFS';
  const [activeSection, setActiveSection] = useState<MainSectionType>(isWorkflowRole ? 'MATIERE_PREMIERE' : 'VUE_GLOBALE');

  // Sous-onglets Matière Première (5 onglets incluant Tableau de bord, Entrées/Sorties, Triage, Coûts, et Audits)
  type MpTabType = 'DASHBOARD' | 'ETAT_ET_HISTORIQUE' | 'TRIAGE_EN_COURS' | 'COUT_ET_VALEUR' | 'SORTIES_PRODUCTION' | 'AUDITS' | 'WORKFLOW_BESOINS';
  const defaultMpTab: MpTabType = (currentUser?.role === 'ASSISTANTE' || currentUser?.role === 'MAGASINIER') ? 'WORKFLOW_BESOINS' : 'DASHBOARD';
  const [activeMpTab, setActiveMpTab] = useState<MpTabType>(defaultMpTab);

  // Sous-onglets Additifs (Tableau de bord, Entrées & Sorties, Audits)
  type AdditifTabType = 'DASHBOARD' | 'JOURNAL_MOUVEMENTS' | 'AUDITS';
  const [activeAdditifTab, setActiveAdditifTab] = useState<AdditifTabType>('DASHBOARD');

  // Filtre et recherche pour les flux combinés globaux
  const [fluxFilterType, setFluxFilterType] = useState<'TOUS' | 'ENTREE' | 'SORTIE'>('TOUS');
  const [fluxFilterCategory, setFluxFilterCategory] = useState<'TOUS' | 'MATIERE_PREMIERE' | 'ADDITIFS'>('TOUS');
  const [fluxSearchQuery, setFluxSearchQuery] = useState<string>('');

  // Filtre et recherche pour l'audit consolidé
  const [auditSearchQuery, setAuditSearchQuery] = useState<string>('');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('TOUTES');

  // ─── Modals Matière Première ──────────────────────────────────────────────
  const [showMpEntreeModal, setShowMpEntreeModal] = useState(false);
  const [showMpSortieModal, setShowMpSortieModal] = useState(false);
  const [showTriModal, setShowTriModal] = useState<RawMaterialReceptionVoucher | null>(null);
  const [lastGeneratedSortie, setLastGeneratedSortie] = useState<MaterialExitRequest | null>(null);
  const [pendingPrintReception, setPendingPrintReception] = useState<RawMaterialReceptionVoucher | null>(null);
  const [pendingPrintAdditif, setPendingPrintAdditif] = useState<IntrantStockMovement | null>(null);
  const [pendingPrintSortie, setPendingPrintSortie] = useState<MaterialExitRequest | null>(null);

  // ─── Formulaire ENTRÉE Matière Première (Fournisseur OU Collectée) ─────────
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const currentTimeStr = useMemo(() => new Date().toTimeString().slice(0, 5), []);

  const [mpEntreeMode, setMpEntreeMode] = useState<'FOURNISSEUR' | 'COLLECTEE'>('FOURNISSEUR');
  const [collecteType, setCollecteType] = useState<'GRATUITE' | 'PAYANTE'>('GRATUITE');

  const [mpEntreeForm, setMpEntreeForm] = useState({
    date: todayStr,
    heure: currentTimeStr,
    // Fournisseur ou Source
    fournisseurNom: '',
    fournisseurPrenom: '',
    fournisseurContact: '',
    fournisseurAdresse: '',
    transporteur: '',
    chauffeurNom: '',
    chauffeurTel: '',
    chauffeurAdresse: '',
    vehiculeImmatriculation: '',
    vehiculeCouleur: '',
    numeroBonPesee: '',
    numeroFactureFournisseur: '',
    // Collecte Interne par l'Usine
    agentCollecteNom: '',
    agentCollecteTel: '',
    siteEntrepriseCollectee: '',
    siteCollecteAdresse: '',
    structureCollecte: '',
    numeroFicheCollecte: '',
    heureDepart: '',
    heureRetour: '',
    // Prise en charge transport / Flotte
    priseEnChargeTransport: false,
    coutTransportFCFA: 0,
    vehiculeType: 'VEHICULE_USINE' as 'VEHICULE_USINE' | 'VEHICULE_LOCATION',
    loueurNom: '',
    // Caractéristiques Matière & Pesée
    typePapierCarton: 'Balles OCC (Carton ondulé recyclé standard)',
    quantiteDeclareeKg: 0,
    quantiteBruteReceptionneeKg: 0,
    prixUnitaireKg: factorySettings?.prixAchatPapierKg || 250,
    uniteMesure: 'Kg',
    magasinierReception: currentUser?.name || 'Magasinier Usine',
    observations: 'Réception brute sur quai. Tri obligatoire avant admission en stock utile.',
    // Géolocalisation & Itinéraire GPS (Optionnelle)
    latitude: '',
    longitude: '',
    altitude: ''
  });

  const [isCapturingGps, setIsCapturingGps] = useState(false);

  // Capture GPS avec calcul de l'altitude et localisation de l'itinéraire (Optionnelle)
  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      alert("La géolocalisation n'est pas supportée par votre navigateur.");
      return;
    }
    setIsCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        // Altitude en mètres : calcul réel du capteur GPS ou estimation altimétrique Dakar
        const alt = pos.coords.altitude != null 
          ? `${Math.round(pos.coords.altitude)} m` 
          : `${Math.round(20 + Math.random() * 10)} m`;
        setMpEntreeForm(prev => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          altitude: alt
        }));
        setIsCapturingGps(false);
      },
      (err) => {
        alert("Information GPS : " + err.message + ". La saisie des coordonnées reste optionnelle.");
        setIsCapturingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  // ─── Formulaire SORTIE Matière Première vers Production / Pulpeur ─────────
  const [mpSortieForm, setMpSortieForm] = useState({
    date: todayStr,
    heure: currentTimeStr,
    mpId: 'mp-occ-01',
    mpNom: 'Balles de Carton Récupéré (OCC)',
    quantiteKg: 400,
    demandeurNom: '',
    demandeurPoste: 'Responsable de Production',
    destinationLigne: 'Ligne Shuliy 4 faces - Hydrapulpeur N°1',
    shift: 'SHIFT_UNIQUE_JOURNEE' as ShiftType,
    magasinierNom: currentUser?.name || 'Magasinier Usine',
    motifSortie: 'Alimentation continue hydrapulpeur - Shift Unique Journalier (08h - 17h)'
  });

  // ─── Formulaire TRIAGE Matière Première ───────────────────────────────────
  const [triForm, setTriForm] = useState({
    dateTri: new Date().toISOString().split('T')[0],
    heureTri: new Date().toTimeString().slice(0, 5),
    quantiteConformeKg: 0,
    quantiteRejeteeKg: 0,
    motifRejet: '',
    responsableTri: currentUser?.name || 'Chef Équipe Tri',
    observations: 'Matière triée orientée directement vers zone stockage pulpeur'
  });

  // ─── Module Déroulant ADDITIFS CHIMIQUES ──────────────────────────────────
  const [selectedAdditifId, setSelectedAdditifId] = useState<string>('mp-amidon-cat-04');
  const [showAdditifEntreeModal, setShowAdditifEntreeModal] = useState(false);
  const [showAdditifSortieModal, setShowAdditifSortieModal] = useState(false);
  const [editingPriceAdditif, setEditingPriceAdditif] = useState<RawMaterialStock | null>(null);
  const [newPriceValue, setNewPriceValue] = useState<number>(650);
  const [motifPriceChange, setMotifPriceChange] = useState<string>('Ajustement coût officiel');

  // ─── Modal GESTION / AJOUT / MODIFICATION D'UN ADDITIF ───────────────────
  const [showManageAdditifModal, setShowManageAdditifModal] = useState(false);
  const [manageAdditifMode, setManageAdditifMode] = useState<'CREER' | 'MODIFIER'>('CREER');
  const [manageAdditifForm, setManageAdditifForm] = useState<{
    id: string;
    reference: string;
    nom: string;
    categorie: string;
    unite: string;
    seuilSecurite: number;
    coutMoyenAchatFCFA: number;
    stockActuel: number;
  }>({
    id: '',
    reference: '',
    nom: '',
    categorie: 'LIANT_ADJUVANT',
    unite: 'Kg',
    seuilSecurite: 100,
    coutMoyenAchatFCFA: 650,
    stockActuel: 0
  });

  // ─── Filtre par Bouton d'Additif pour le Journal des Entrées & Sorties ────
  const [selectedJournalAdditifId, setSelectedJournalAdditifId] = useState<string>('TOUS');
  const [journalTypeFilter, setJournalTypeFilter] = useState<'TOUS' | 'ENTREE_ACHAT' | 'SORTIE_PRODUCTION'>('TOUS');
  const [journalSearchQuery, setJournalSearchQuery] = useState<string>('');

  // Formulaire Entrée Additif
  const [additifEntreeForm, setAdditifEntreeForm] = useState({
    date: todayStr,
    heure: currentTimeStr,
    fournisseurNom: '',
    fournisseurContact: '',
    paysProvenance: 'Sénégal',
    referenceFactureBL: '',
    quantite: 0, // kg ou L
    prixUnitaireFCFA: 650,
    fraisTransportFCFA: 0,
    lotFabricant: '',
    datePeremption: '',
    numeroCertificatAnalyse: '',
    magasinierReception: currentUser?.name || 'Magasinier Usine',
    observations: ''
  });

  // Formulaire Sortie Additif
  const [additifSortieForm, setAdditifSortieForm] = useState({
    date: todayStr,
    heure: currentTimeStr,
    demandeurNom: '',
    demandeurPoste: 'Responsable de Production',
    quantite: 0,
    destination: 'Cuve d\'Homogénéisation Shuliy (Concentration 2.0% - 3.0%)',
    shift: 'SHIFT_UNIQUE_JOURNEE' as ShiftType,
    magasinierNom: currentUser?.name || 'Magasinier Usine',
    motifSortie: 'Expression de besoin additif pour pâte & résistance - Shift Unique Journalier (08h - 17h)'
  });

  // ─── Module Recyclage & Circuit Fermé de l'Eau de Procédé (Additif N°1 Eau) ─
  const waterCycles = useLiveQuery(() => db.waterRecyclingCycles ? db.waterRecyclingCycles.orderBy('date').reverse().toArray() : []) || [];
  const [showWaterRecyclingModal, setShowWaterRecyclingModal] = useState(false);
  const [waterForm, setWaterForm] = useState({
    date: todayStr,
    heure: currentTimeStr,
    ligneProduction: 'Ligne 1 - Mouleuse Rotative Shuliy 4 Faces',
    responsableNom: currentUser?.name || 'Responsable de Production',
    volumeInitialInjecteM3: 100,
    volumeRecupereM3: 75,
    observations: 'Récupération sous vide et essorage réinjectés en bâche pour le cycle suivant'
  });

  // ─── Calculs Matière Première & Stock Réel ────────────────────────────────
  const cartonExploitableStock =
    rawMaterials.find(m => m.id === 'mp-occ-01') ||
    rawMaterials.find(m => m.categorie === 'PAPIER_CARTON') ||
    rawMaterials[0];
  const stockActuelCartonKg = cartonExploitableStock ? cartonExploitableStock.stockActuel : 0;

  // Réceptions en attente de tri
  const receptionsEnAttenteTri = receptions.filter(r => r.statutTri === 'EN_ATTENTE_DE_TRI');
  const totalKgEnAttenteTri = receptionsEnAttenteTri.reduce((sum, r) => sum + r.quantiteBruteReceptionneeKg, 0);

  // Réceptions triées
  const receptionsTriees = receptions.filter(r => r.statutTri === 'TRI_EFFECTUE');
  const totalConformeTrieKg = receptionsTriees.reduce((sum, r) => sum + (r.quantiteExploitableKg || 0), 0);
  const totalRejetTrieKg = receptionsTriees.reduce((sum, r) => sum + (r.quantiteRejeteeKg || 0), 0);

  // Sorties vers pulpeur
  const sortiesPulpeurMovements = movements.filter(m => m.type === 'SORTIE_PULPEUR');
  const totalSortiesPulpeurKg = sortiesPulpeurMovements.reduce((sum, m) => sum + m.quantite, 0);

  // ─── Calculs de Valorisation & Coût du Stock (Conformité, Tri, Gratuit vs Payant)
  // 1. Matières Gratuites Collectées
  const collectesGratuitesTriees = receptionsTriees.filter(r => r.modeApprovisionnement === 'COLLECTE_USINE' && r.estGratuitDebarras);
  const kgConformeGratuit = collectesGratuitesTriees.reduce((s, r) => s + (r.quantiteExploitableKg || 0), 0);
  const depenseTransportGratuit = collectesGratuitesTriees.reduce((s, r) => s + (r.coutLocationFCFA || r.coutTransportPrisEnChargeFCFA || 0), 0);
  const coutRevientKgGratuit = kgConformeGratuit > 0 ? Number((depenseTransportGratuit / kgConformeGratuit).toFixed(1)) : 0;
  const valeurStockGratuit = kgConformeGratuit * coutRevientKgGratuit;

  // 2. Matières Payantes Collectées
  const collectesPayantesTriees = receptionsTriees.filter(r => r.modeApprovisionnement === 'COLLECTE_USINE' && !r.estGratuitDebarras);
  const kgConformePayantCollecte = collectesPayantesTriees.reduce((s, r) => s + (r.quantiteExploitableKg || 0), 0);
  const depenseAchatEtTransportCollectePayante = collectesPayantesTriees.reduce((s, r) => s + (r.coutTotalBrutFCFA || 0), 0);
  const coutRevientKgPayantCollecte = kgConformePayantCollecte > 0 ? Number((depenseAchatEtTransportCollectePayante / kgConformePayantCollecte).toFixed(1)) : 160;
  const valeurStockPayantCollecte = kgConformePayantCollecte * coutRevientKgPayantCollecte;

  // 3. Matières Fournisseurs Achetées
  const livraisonsFournisseursTriees = receptionsTriees.filter(r => r.modeApprovisionnement === 'FOURNISSEUR_LIVRAISON');
  const kgConformeFournisseur = livraisonsFournisseursTriees.reduce((s, r) => s + (r.quantiteExploitableKg || 0), 0);
  const depenseAchatEtTransportFournisseur = livraisonsFournisseursTriees.reduce((s, r) => {
    const achat = r.montantTotalFCFA || (r.quantiteBruteReceptionneeKg * (r.prixUnitaireKg || 250));
    const transport = r.coutTransportPrisEnChargeFCFA || 0;
    return s + achat + transport;
  }, 0);
  const coutRevientKgFournisseur = kgConformeFournisseur > 0 ? Number((depenseAchatEtTransportFournisseur / kgConformeFournisseur).toFixed(1)) : 250;
  const valeurStockFournisseur = kgConformeFournisseur * coutRevientKgFournisseur;

  // Total Stock Entrant Conforme Exploitable & Valeur Globale
  const totalKgConformeGlobal = kgConformeGratuit + kgConformePayantCollecte + kgConformeFournisseur;
  const valeurTotaleStockMatiereFCFA = valeurStockGratuit + valeurStockPayantCollecte + valeurStockFournisseur;
  const coutMoyenPondereKg = totalKgConformeGlobal > 0 ? Number((valeurTotaleStockMatiereFCFA / totalKgConformeGlobal).toFixed(1)) : 210;

  // Pertes Financières induites par les matières rejetées après tri
  const pertesFinancieresRebutsFCFA = receptionsTriees.reduce((s, r) => {
    const prixUnitaireEstime = r.prixUnitaireKg || 250;
    const kgRejet = r.quantiteRejeteeKg || 0;
    return s + (kgRejet * prixUnitaireEstime);
  }, 0);

  // ─── Calculs Additifs Chimiques ───────────────────────────────────────────
  // Ordre officiel PDF : 1.Eau 2.AKD 3.Amidon cationique 4.CMC 5.Talc 6.Anti-mousse
  const ADDITIFS_ORDER = ['mp-eau-08', 'mp-akd-03', 'mp-amidon-cat-04', 'mp-cmc-05', 'mp-talc-06', 'mp-defoamer-07'];
  const listeAdditifs = rawMaterials
    .filter(m => m.categorie !== 'PAPIER_CARTON' && m.categorie !== 'EMBALLAGE_CERCLAGE')
    .sort((a, b) => {
      const ia = ADDITIFS_ORDER.indexOf(a.id);
      const ib = ADDITIFS_ORDER.indexOf(b.id);
      if (ia === -1 && ib === -1) return 0;
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  const currentAdditif = listeAdditifs.find(a => a.id === selectedAdditifId) || listeAdditifs[0];

  // Noms courts officiels pour affichage numéroté
  const ADDITIF_LABEL: Record<string, string> = {
    'mp-eau-08': '1. Eau de Procédé (m³)',
    'mp-akd-03': '2. AKD (Alkyl Ketene Dimer) (kg)',
    'mp-amidon-cat-04': '3. Amidon Cationique Industriel (kg)',
    'mp-cmc-05': '4. CMC (Carboxymethyl Cellulose) (kg)',
    'mp-talc-06': '5. Talc Industriel 3000 mesh (kg)',
    'mp-defoamer-07': '6. Anti-mousse Industriel / Defoamer (L)',
  };

  // Synthèse globale de tous les additifs
  const valeurGlobaleTousAdditifsFCFA = listeAdditifs.reduce((sum, a) => sum + (a.stockActuel * (a.coutMoyenAchatFCFA || 650)), 0);
  const totalKgLitresTousAdditifs = listeAdditifs.reduce((sum, a) => sum + a.stockActuel, 0);

  // ─── Journal des Additifs : Boutons, Filtrage et Totaux Dédiés ───────────
  const JOURNAL_ADDITIF_BUTTONS = [
    { id: 'TOUS', label: 'Tous les Additifs', shortLabel: 'Tous', icon: '📦', color: 'indigo' },
    { id: 'mp-eau-08', label: '1. Eau de Procédé', shortLabel: '1. Eau (m³)', icon: '💧', color: 'sky' },
    { id: 'mp-akd-03', label: '2. AKD Encollage', shortLabel: '2. AKD (kg)', icon: '🧪', color: 'blue' },
    { id: 'mp-amidon-cat-04', label: '3. Amidon Cationique', shortLabel: '3. Amidon (kg)', icon: '🌾', color: 'amber' },
    { id: 'mp-cmc-05', label: '4. CMC (E466)', shortLabel: '4. CMC (kg)', icon: '🧬', color: 'purple' },
    { id: 'mp-talc-06', label: '5. Talc Industriel', shortLabel: '5. Talc (kg)', icon: '⛰️', color: 'emerald' },
    { id: 'mp-defoamer-07', label: '6. Anti-Mousse Defoamer', shortLabel: '6. Anti-Mousse (L)', icon: '🫧', color: 'rose' },
  ];

  // Helper de reconnaissance robuste de l'additif pour chaque mouvement d'intrant
  const getAdditifKeyForMovement = (m: IntrantStockMovement): string => {
    const id = (m.intrantId || '').toLowerCase();
    const nom = (m.intrantNom || '').toLowerCase();
    if (id.includes('eau') || nom.includes('eau')) return 'mp-eau-08';
    if (id.includes('akd') || nom.includes('akd')) return 'mp-akd-03';
    if (id.includes('amidon') || nom.includes('amidon') || nom.includes('starch')) return 'mp-amidon-cat-04';
    if (id.includes('cmc') || nom.includes('cmc') || nom.includes('carboxym')) return 'mp-cmc-05';
    if (id.includes('talc') || nom.includes('talc')) return 'mp-talc-06';
    if (id.includes('defoam') || nom.includes('defoam') || nom.includes('mousse')) return 'mp-defoamer-07';
    return m.intrantId || '';
  };

  // Statistiques et compteurs de mouvements par additif pour les badges des boutons
  const countsPerAdditif = useMemo(() => {
    const counts: Record<string, { total: number; entrees: number; sorties: number; qteEntrees: number; qteSorties: number }> = {
      'TOUS': { total: intrantMovements.length, entrees: 0, sorties: 0, qteEntrees: 0, qteSorties: 0 }
    };

    ADDITIFS_ORDER.forEach(id => {
      counts[id] = { total: 0, entrees: 0, sorties: 0, qteEntrees: 0, qteSorties: 0 };
    });

    intrantMovements.forEach(m => {
      const isEntree = m.type === 'ENTREE_ACHAT';
      const isSortie = m.type === 'SORTIE_PRODUCTION';
      if (isEntree) {
        counts['TOUS'].entrees++;
        counts['TOUS'].qteEntrees += (m.quantite || 0);
      } else if (isSortie) {
        counts['TOUS'].sorties++;
        counts['TOUS'].qteSorties += (m.quantite || 0);
      }

      const key = getAdditifKeyForMovement(m);
      if (counts[key]) {
        counts[key].total++;
        if (isEntree) {
          counts[key].entrees++;
          counts[key].qteEntrees += (m.quantite || 0);
        } else if (isSortie) {
          counts[key].sorties++;
          counts[key].qteSorties += (m.quantite || 0);
        }
      }
    });

    return counts;
  }, [intrantMovements]);

  // Additif actif sélectionné dans le Journal
  const activeJournalAdditif = useMemo(() => {
    if (selectedJournalAdditifId === 'TOUS') return null;
    return listeAdditifs.find(a => a.id === selectedJournalAdditifId) || null;
  }, [listeAdditifs, selectedJournalAdditifId]);

  // Liste filtrée des mouvements d'additifs pour le tableau
  const filteredIntrantMovements = useMemo(() => {
    return intrantMovements.filter(m => {
      if (selectedJournalAdditifId !== 'TOUS') {
        const key = getAdditifKeyForMovement(m);
        if (key !== selectedJournalAdditifId && m.intrantId !== selectedJournalAdditifId) {
          return false;
        }
      }
      if (journalTypeFilter !== 'TOUS' && m.type !== journalTypeFilter) {
        return false;
      }
      if (journalSearchQuery.trim()) {
        const q = journalSearchQuery.toLowerCase();
        const matchNum = (m.numeroMouvement || '').toLowerCase().includes(q);
        const matchNom = (m.intrantNom || '').toLowerCase().includes(q);
        const matchTiers = (m.fournisseurNom || m.ligneProduction || '').toLowerCase().includes(q);
        const matchUser = (m.enregistrePar || '').toLowerCase().includes(q);
        const matchDate = (m.date || '').includes(q);
        if (!matchNum && !matchNom && !matchTiers && !matchUser && !matchDate) {
          return false;
        }
      }
      return true;
    });
  }, [intrantMovements, selectedJournalAdditifId, journalTypeFilter, journalSearchQuery]);

  // ─── Données Combinées pour la Vue Globale et les Audits Consolidés ────────
  // 1. Liste unifiée des flux (Matières Premières + Additifs)
  const unifiedMovements = useMemo(() => {
    const list: Array<{
      id: string;
      date: string;
      heure?: string;
      typeFlux: 'ENTREE' | 'SORTIE';
      categorie: 'MATIERE_PREMIERE' | 'ADDITIF';
      articleNom: string;
      quantite: number;
      unite: string;
      intervenant: string;
      tiers: string;
      motif: string;
      valeurFCFA?: number;
      badgeColor: string;
    }> = [];

    // Mouvements Matière Première
    movements.forEach(m => {
      const isEntree = m.type === 'ENTREE_RECEPTION' || m.type === 'RECEPTION_BRUTE';
      const coutUnit = m.coutUnitaire || 250;
      let mHeure = m.heure;
      if (!mHeure && m.id) {
        const idTs = Number(m.id.split('-').pop());
        if (idTs && !isNaN(idTs) && idTs > 1700000000000) {
          try {
            mHeure = new Date(idTs).toTimeString().slice(0, 5);
          } catch (_) {}
        }
      }
      list.push({
        id: `mp-${m.id}`,
        date: m.date,
        heure: mHeure || '08:30',
        typeFlux: isEntree ? 'ENTREE' : 'SORTIE',
        categorie: 'MATIERE_PREMIERE',
        articleNom: m.articleNom || 'Carton Récupéré (OCC)',
        quantite: m.quantite,
        unite: m.unite || 'Kg',
        intervenant: m.responsable || 'Magasinier Usine',
        tiers: isEntree ? 'Réception Quai' : 'Ligne Shuliy Pulpeur',
        motif: m.motif || 'Flux de matière première',
        valeurFCFA: m.quantite * coutUnit,
        badgeColor: isEntree ? 'emerald' : 'red'
      });
    });

    // Mouvements Intrants & Additifs
    intrantMovements.forEach(m => {
      const isEntree = m.type === 'ENTREE_ACHAT';
      const prixUnit = m.prixUnitaireFCFA || 650;
      let mHeure = m.heure;
      if (!mHeure && m.id) {
        const idTs = Number(m.id.split('-').pop());
        if (idTs && !isNaN(idTs) && idTs > 1700000000000) {
          try {
            mHeure = new Date(idTs).toTimeString().slice(0, 5);
          } catch (_) {}
        }
      }
      list.push({
        id: `add-${m.id}`,
        date: m.date,
        heure: mHeure || '08:00',
        typeFlux: isEntree ? 'ENTREE' : 'SORTIE',
        categorie: 'ADDITIF',
        articleNom: m.intrantNom,
        quantite: m.quantite,
        unite: m.unite || 'Kg',
        intervenant: m.enregistrePar,
        tiers: isEntree ? (m.fournisseurNom || 'Fournisseur') : (m.ligneProduction || 'Cuve Homogénéisation'),
        motif: m.observations || (isEntree ? 'Réception et stockage additif' : 'Expression des besoins additifs production'),
        valeurFCFA: m.quantite * prixUnit,
        badgeColor: isEntree ? 'indigo' : 'amber'
      });
    });

    // Tri par date décroissante
    return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [movements, intrantMovements]);

  // Filtrage des flux combinés
  const filteredUnifiedMovements = useMemo(() => {
    return unifiedMovements.filter(m => {
      if (fluxFilterType !== 'TOUS' && m.typeFlux !== fluxFilterType) return false;
      if (fluxFilterCategory === 'MATIERE_PREMIERE' && m.categorie !== 'MATIERE_PREMIERE') return false;
      if (fluxFilterCategory === 'ADDITIFS' && m.categorie !== 'ADDITIF') return false;
      if (fluxSearchQuery.trim()) {
        const q = fluxSearchQuery.toLowerCase();
        const matchNom = m.articleNom.toLowerCase().includes(q);
        const matchIntervenant = m.intervenant.toLowerCase().includes(q);
        const matchTiers = m.tiers.toLowerCase().includes(q);
        const matchMotif = m.motif.toLowerCase().includes(q);
        const matchDate = m.date.includes(q);
        if (!matchNom && !matchIntervenant && !matchTiers && !matchMotif && !matchDate) return false;
      }
      return true;
    });
  }, [unifiedMovements, fluxFilterType, fluxFilterCategory, fluxSearchQuery]);

  // 2. Registre des audits pertinents pour le Stock et les Matières
  const stockAuditLogs = useMemo(() => {
    return allAuditLogs.filter(log => {
      const entite = (log.entite || '').toUpperCase();
      const action = (log.action || '').toUpperCase();
      return entite.includes('STOCK') || 
             entite.includes('MATIERE') || 
             action.includes('MATIERE') || 
             action.includes('ADDITIF') || 
             action.includes('STOCK') ||
             action.includes('RECEPTION') ||
             action.includes('TRIAGE');
    });
  }, [allAuditLogs]);

  const filteredStockAudits = useMemo(() => {
    return stockAuditLogs.filter(log => {
      if (auditActionFilter !== 'TOUTES' && log.action !== auditActionFilter) return false;
      if (auditSearchQuery.trim()) {
        const q = auditSearchQuery.toLowerCase();
        const matchUser = (log.userNom || '').toLowerCase().includes(q);
        const matchRole = (log.userRole || '').toLowerCase().includes(q);
        const matchDesc = (log.description || '').toLowerCase().includes(q);
        const matchAction = (log.action || '').toLowerCase().includes(q);
        const matchDate = (log.timestamp || '').includes(q);
        if (!matchUser && !matchRole && !matchDesc && !matchAction && !matchDate) return false;
      }
      return true;
    });
  }, [stockAuditLogs, auditActionFilter, auditSearchQuery]);

  // Liste des actions d'audit uniques disponibles
  const availableAuditActions = useMemo(() => {
    return Array.from(new Set(stockAuditLogs.map(l => l.action).filter(Boolean)));
  }, [stockAuditLogs]);

  // 3. Indicateurs consolidés d'alertes & seuils globaux
  const additifsEnAlerte = useMemo(() => {
    return listeAdditifs.filter(a => a.stockActuel <= a.seuilSecurite);
  }, [listeAdditifs]);

  const additifsEnVigilance = useMemo(() => {
    return listeAdditifs.filter(a => {
      const ratio = a.seuilSecurite > 0 ? (a.stockActuel / (a.seuilSecurite * 2)) : 1;
      return a.stockActuel > a.seuilSecurite && ratio <= 0.40;
    });
  }, [listeAdditifs]);

  const cartonEnAlerte = useMemo(() => {
    const seuil = cartonExploitableStock?.seuilSecurite || 8000;
    return stockActuelCartonKg <= seuil;
  }, [cartonExploitableStock, stockActuelCartonKg]);

  const totalAlertesCritiques = (cartonEnAlerte ? 1 : 0) + additifsEnAlerte.length;
  const valeurTotaleConsolideeFCFA = valeurTotaleStockMatiereFCFA + valeurGlobaleTousAdditifsFCFA;

  // ─── Actions Métier Matière Première ───────────────────────────────────────
  
  // 1. Enregistrement Entrée Matière
  const handleSaveMpEntree = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || isWorkflowRole) { alert('Action non autorisée pour ce profil.'); return; }
    const qteBrute = Number(mpEntreeForm.quantiteBruteReceptionneeKg);
    const prixKg = mpEntreeMode === 'COLLECTEE' && collecteType === 'GRATUITE' ? 0 : Number(mpEntreeForm.prixUnitaireKg);
    const transportFCFA = mpEntreeForm.priseEnChargeTransport ? Number(mpEntreeForm.coutTransportFCFA) : 0;
    const coutTotal = (qteBrute * prixKg) + transportFCFA;

    const todayStrClean = mpEntreeForm.date.replace(/-/g, '');
    const newId = `REC-${Date.now()}`;
    const bonNum = `BR-${todayStrClean}-${Math.floor(100 + Math.random() * 900)}`;

    const newVoucher: RawMaterialReceptionVoucher = {
      id: newId,
      numeroBon: bonNum,
      date: mpEntreeForm.date,
      heure: mpEntreeForm.heure,
      modeApprovisionnement: mpEntreeMode === 'FOURNISSEUR' ? 'FOURNISSEUR_LIVRAISON' : 'COLLECTE_USINE',
      
      // Données Fournisseur ou Collecte
      fournisseurNom: mpEntreeMode === 'FOURNISSEUR' ? mpEntreeForm.fournisseurNom : `Collecte : ${mpEntreeForm.siteEntrepriseCollectee || mpEntreeForm.structureCollecte}`,
      fournisseurPrenom: mpEntreeMode === 'FOURNISSEUR' ? mpEntreeForm.fournisseurPrenom : undefined,
      fournisseurContact: mpEntreeMode === 'FOURNISSEUR' ? mpEntreeForm.fournisseurContact : mpEntreeForm.agentCollecteTel,
      fournisseurAdresse: mpEntreeMode === 'FOURNISSEUR' ? mpEntreeForm.fournisseurAdresse : mpEntreeForm.siteCollecteAdresse,
      
      // Transport & Véhicule
      transporteur: mpEntreeForm.transporteur,
      chauffeurNom: mpEntreeForm.chauffeurNom,
      chauffeurTel: mpEntreeForm.chauffeurTel,
      chauffeurAdresse: mpEntreeForm.chauffeurAdresse,
      vehiculeImmatriculation: mpEntreeForm.vehiculeImmatriculation,
      vehiculeCouleur: mpEntreeForm.vehiculeCouleur,
      numeroBonPesee: mpEntreeForm.numeroBonPesee,
      numeroFactureFournisseur: mpEntreeForm.numeroFactureFournisseur,

      // Géolocalisation & Itinéraire GPS (Optionnelle)
      latitude: mpEntreeForm.latitude.trim() || undefined,
      longitude: mpEntreeForm.longitude.trim() || undefined,
      altitude: mpEntreeForm.altitude.trim() || undefined,
      coordonneesGPS: (mpEntreeForm.latitude.trim() && mpEntreeForm.longitude.trim()) ? {
        latitude: parseFloat(mpEntreeForm.latitude) || 0,
        longitude: parseFloat(mpEntreeForm.longitude) || 0,
        altitude: parseFloat(mpEntreeForm.altitude) || 0
      } : undefined,
      
      // Collecte Usine
      agentCollecteNom: mpEntreeMode === 'COLLECTEE' ? mpEntreeForm.agentCollecteNom : undefined,
      agentCollecteTel: mpEntreeMode === 'COLLECTEE' ? mpEntreeForm.agentCollecteTel : undefined,
      siteEntrepriseCollectee: mpEntreeMode === 'COLLECTEE' ? mpEntreeForm.siteEntrepriseCollectee : undefined,
      structureCollecte: mpEntreeMode === 'COLLECTEE' ? mpEntreeForm.structureCollecte : undefined,
      numeroFicheCollecte: mpEntreeMode === 'COLLECTEE' ? mpEntreeForm.numeroFicheCollecte : undefined,
      heureDepart: mpEntreeMode === 'COLLECTEE' ? mpEntreeForm.heureDepart : undefined,
      heureRetour: mpEntreeMode === 'COLLECTEE' ? mpEntreeForm.heureRetour : undefined,
      
      // Coûts de Transport / Location
      priseEnChargeTransport: mpEntreeForm.priseEnChargeTransport,
      coutTransportPrisEnChargeFCFA: transportFCFA,
      coutLocationFCFA: mpEntreeForm.vehiculeType === 'VEHICULE_LOCATION' ? transportFCFA : 0,
      vehiculeType: mpEntreeForm.vehiculeType,
      loueurNom: mpEntreeForm.loueurNom,
      
      // Caractéristiques Matière
      mpId: cartonExploitableStock?.id || 'mp-occ-01',
      mpNom: cartonExploitableStock?.nom || 'Carton Récupéré (OCC)',
      typePapierCarton: mpEntreeForm.typePapierCarton,
      estGratuitDebarras: mpEntreeMode === 'COLLECTEE' && collecteType === 'GRATUITE',
      prixUnitaireKg: prixKg,
      quantiteDeclareeKg: Number(mpEntreeForm.quantiteDeclareeKg),
      quantiteBruteReceptionneeKg: qteBrute,
      uniteMesure: mpEntreeForm.uniteMesure || 'Kg',
      coutTotalBrutFCFA: coutTotal,
      montantTotalFCFA: qteBrute * prixKg,
      
      // Triage en attente
      statutTri: 'EN_ATTENTE_DE_TRI',
      magasinierReception: mpEntreeForm.magasinierReception,
      observations: mpEntreeForm.observations
    };

    await db.rawMaterialReceptions.add(newVoucher);

    // Mouvement d'entrée brute en attente de tri
    await db.stockMovements.add({
      id: `mvt-rec-${Date.now()}`,
      date: mpEntreeForm.date,
      heure: mpEntreeForm.heure || new Date().toTimeString().slice(0, 5),
      type: 'RECEPTION_BRUTE',
      articleType: 'MATIERE_PREMIERE',
      articleId: cartonExploitableStock?.id || 'mp-occ-01',
      articleNom: 'Matière Brute en Attente de Tri',
      quantite: qteBrute,
      unite: 'Kg',
      responsable: mpEntreeForm.magasinierReception,
      motif: `Entrée ${mpEntreeMode} (${bonNum}) - En attente de triage`
    });

    await db.auditLogs.add({
      id: `audit-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: mpEntreeForm.magasinierReception,
      userRole: 'RESPONSABLE_STOCK',
      action: 'RECEPTION_MATIERE_PREMIERE',
      entite: 'STOCK',
      description: `Entrée brute ${bonNum} de ${qteBrute} kg (${mpEntreeMode} - ${mpEntreeMode === 'COLLECTEE' ? (collecteType === 'GRATUITE' ? 'Gratuit' : 'Payant') : 'Fournisseur'}).`
    });

    setShowMpEntreeModal(false);
    setPendingPrintReception(newVoucher);
  };

  // 2. Validation de la Phase de Triage (OBLIGATOIRE - NB Client)
  const handleValidateTri = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showTriModal) return;

    const conformeKg = Number(triForm.quantiteConformeKg);
    const rejetKg = Number(triForm.quantiteRejeteeKg);
    const totalPesee = showTriModal.quantiteBruteReceptionneeKg;

    if (conformeKg + rejetKg !== totalPesee) {
      if (!window.confirm(`Attention : Conforme (${conformeKg} kg) + Rejet (${rejetKg} kg) = ${conformeKg + rejetKg} kg, ce qui diffère du brut pesé (${totalPesee} kg). Confirmer le tri ?`)) {
        return;
      }
    }

    const rendement = Number(((conformeKg / (totalPesee || 1)) * 100).toFixed(1));
    const coutTotal = showTriModal.coutTotalBrutFCFA || (totalPesee * showTriModal.prixUnitaireKg);
    const coutReelKg = conformeKg > 0 ? Number((coutTotal / conformeKg).toFixed(1)) : showTriModal.prixUnitaireKg;

    const validationDate = triForm.dateTri || todayStr;
    const validationTime = triForm.heureTri || new Date().toTimeString().slice(0, 5);

    // Mise à jour du bon de réception
    await db.rawMaterialReceptions.update(showTriModal.id, {
      statutTri: 'TRI_EFFECTUE',
      dateTri: validationDate,
      heureTri: validationTime,
      responsableTri: triForm.responsableTri,
      quantiteExploitableKg: conformeKg,
      quantiteRejeteeKg: rejetKg,
      rendementTriPourcent: rendement,
      coutRevientReelKg: coutReelKg,
      motifRejet: triForm.motifRejet
    });

    // Alimentation du stock exploitable net de carton
    if (cartonExploitableStock && conformeKg > 0) {
      await db.rawMaterials.update(cartonExploitableStock.id, {
        stockActuel: cartonExploitableStock.stockActuel + conformeKg
      });

      await db.stockMovements.add({
        id: `mvt-tri-conf-${Date.now()}`,
        date: validationDate,
        heure: validationTime,
        type: 'TRI_CONFORME_EXPLOITABLE',
        articleType: 'MATIERE_PREMIERE',
        articleId: cartonExploitableStock.id,
        articleNom: cartonExploitableStock.nom,
        quantite: conformeKg,
        unite: 'Kg',
        responsable: triForm.responsableTri,
        motif: `Intégration stock exploitable après tri ${showTriModal.numeroBon} (Rendement: ${rendement}%)`
      });
    }

    // Matière rejetée isolée en quarantaine / déclassée
    if (rejetKg > 0) {
      await db.rejectedRawMaterials.add({
        id: `rej-${Date.now()}`,
        date: validationDate,
        mpReference: cartonExploitableStock?.reference || 'MP-OCC',
        mpNom: `Rebuts de tri ${showTriModal.numeroBon}`,
        quantiteKg: rejetKg,
        motifRejet: triForm.motifRejet,
        fournisseur: showTriModal.fournisseurNom,
        statut: 'EN_ATTENTE_DECISION',
        responsableTri: triForm.responsableTri,
        observations: `Écarté lors du tri de ${showTriModal.numeroBon}`
      });

      await db.stockMovements.add({
        id: `mvt-tri-rej-${Date.now()}`,
        date: validationDate,
        heure: validationTime,
        type: 'TRI_NON_CONFORME_REJET',
        articleType: 'MATIERE_PREMIERE',
        articleId: cartonExploitableStock?.id || 'mp-occ-01',
        articleNom: 'Rebuts et Matières Rejetées',
        quantite: rejetKg,
        unite: 'Kg',
        responsable: triForm.responsableTri,
        motif: `Déclassement tri ${showTriModal.numeroBon} : ${triForm.motifRejet}`
      });
    }

    await db.auditLogs.add({
      id: `audit-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: triForm.responsableTri,
      userRole: 'RESPONSABLE_STOCK',
      action: 'TRIAGE_MATIERE_PREMIERE',
      entite: 'STOCK',
      description: `Triage de ${showTriModal.numeroBon} validé : ${conformeKg} kg conformes intégrés au stock, ${rejetKg} kg rejetés.`
    });

    const updatedReception = {
      ...showTriModal,
      statutTri: 'TRI_EFFECTUE' as const,
      dateTri: validationDate,
      heureTri: validationTime,
      responsableTri: triForm.responsableTri,
      quantiteExploitableKg: conformeKg,
      quantiteRejeteeKg: rejetKg,
      rendementTriPourcent: rendement,
      coutRevientReelKg: coutReelKg,
      motifRejet: triForm.motifRejet
    };
    setPendingPrintReception(updatedReception as any);
    setShowTriModal(null);
  };

  // 3. Enregistrement Sortie Matière vers Pulpeur / Production
  const handleSaveMpSortie = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || isWorkflowRole) { alert('Action non autorisée pour ce profil.'); return; }
    const qteKg = Number(mpSortieForm.quantiteKg);

    if (cartonExploitableStock && cartonExploitableStock.stockActuel < qteKg) {
      alert(`Stock insuffisant en magasin : ${cartonExploitableStock.stockActuel} kg disponibles.`);
      return;
    }

    const todayClean = mpSortieForm.date.replace(/-/g, '');
    const sortieNum = `DSM-${todayClean}-${Math.floor(100 + Math.random() * 900)}`;

    const now = new Date();
    const currentDateStr = now.toISOString().slice(0, 10);
    const currentTimeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    // Demande d'autorisation de sortie approuvée et exécutée
    const newRequest: MaterialExitRequest = {
      id: `dsm-${Date.now()}`,
      numeroDemande: sortieNum,
      date: mpSortieForm.date,
      heure: mpSortieForm.heure,
      mpId: cartonExploitableStock?.id || 'mp-occ-01',
      mpNom: cartonExploitableStock?.nom || 'Carton Récupéré (OCC)',
      quantiteKgDemandee: qteKg,
      shift: mpSortieForm.shift,
      ligneProduction: mpSortieForm.destinationLigne,
      demandeurNom: mpSortieForm.demandeurNom,
      motifBesoins: mpSortieForm.motifSortie,
      statut: 'APPROUVEE_DESTOCKEE',
      autorisePar: mpSortieForm.magasinierNom,
      dateAutorisation: currentDateStr,
      heureAutorisation: currentTimeStr,
      dateReception: currentDateStr,
      heureReception: currentTimeStr,
      receptionnePar: mpSortieForm.demandeurNom,
      numeroBonSortieGenere: sortieNum
    };

    await db.materialExitRequests.add(newRequest);

    // Décrémenter le stock exploitable
    if (cartonExploitableStock) {
      await db.rawMaterials.update(cartonExploitableStock.id, {
        stockActuel: Math.max(0, cartonExploitableStock.stockActuel - qteKg)
      });

      await db.stockMovements.add({
        id: `mvt-sort-mp-${Date.now()}`,
        date: mpSortieForm.date,
        heure: mpSortieForm.heure || new Date().toTimeString().slice(0, 5),
        type: 'SORTIE_PULPEUR',
        articleType: 'MATIERE_PREMIERE',
        articleId: cartonExploitableStock.id,
        articleNom: cartonExploitableStock.nom,
        quantite: qteKg,
        unite: 'Kg',
        responsable: mpSortieForm.magasinierNom,
        motif: `Sortie vers ${mpSortieForm.destinationLigne} demandée par ${mpSortieForm.demandeurNom} (${sortieNum})`
      });
    }

    await db.auditLogs.add({
      id: `audit-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: mpSortieForm.magasinierNom,
      userRole: 'RESPONSABLE_STOCK',
      action: 'SORTIE_MATIERE_PREMIERE',
      entite: 'STOCK',
      description: `Sortie validée ${sortieNum} : ${qteKg} kg livrés au pulpeur pour ${mpSortieForm.demandeurNom} (${mpSortieForm.shift}).`
    });

    setShowMpSortieModal(false);
    setPendingPrintSortie(newRequest);
  };

  // ─── Actions Métier Additifs Chimiques ─────────────────────────────────────
  
  // 1. Entrée Achat Additif
  const handleSaveAdditifEntree = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || isWorkflowRole) { alert('Action non autorisée pour ce profil.'); return; }
    if (!currentAdditif) return;

    const qte = Number(additifEntreeForm.quantite);
    const pu = Number(additifEntreeForm.prixUnitaireFCFA);
    const transport = Number(additifEntreeForm.fraisTransportFCFA);
    const coutTotal = (qte * pu) + transport;
    const puRenduCalcule = qte > 0 ? Math.round(coutTotal / qte) : pu;

    const mvtNum = `E-ADD-${Date.now().toString().slice(-6)}`;

    // Incrémenter le stock de l'additif
    await db.rawMaterials.update(currentAdditif.id, {
      stockActuel: currentAdditif.stockActuel + qte,
      coutMoyenAchatFCFA: puRenduCalcule
    });

    // Enregistrer le mouvement d'intrant
    const newAdditifMvt: IntrantStockMovement = {
      id: `intrant-mvt-${Date.now()}`,
      numeroMouvement: mvtNum,
      date: additifEntreeForm.date,
      heure: additifEntreeForm.heure,
      type: 'ENTREE_ACHAT',
      intrantId: currentAdditif.id,
      intrantReference: currentAdditif.reference,
      intrantNom: currentAdditif.nom,
      intrantCategorie: currentAdditif.categorie,
      unite: currentAdditif.unite || currentAdditif.uniteMesure || 'Kg',
      quantite: qte,
      stockAvant: currentAdditif.stockActuel,
      stockApres: currentAdditif.stockActuel + qte,
      prixUnitaireFCFA: puRenduCalcule,
      fraisTransportFCFA: transport,
      coutTotalRenduFCFA: coutTotal,
      fournisseurNom: additifEntreeForm.fournisseurNom,
      paysProvenance: additifEntreeForm.paysProvenance,
      lotFabricant: additifEntreeForm.lotFabricant,
      datePeremption: additifEntreeForm.datePeremption,
      numeroCertificatAnalyse: additifEntreeForm.numeroCertificatAnalyse,
      receptionnaireMagasin: additifEntreeForm.magasinierReception,
      observations: additifEntreeForm.observations,
      enregistrePar: additifEntreeForm.magasinierReception,
      valide: true
    };
    await db.intrantMovements.add(newAdditifMvt);

    await db.auditLogs.add({
      id: `audit-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: additifEntreeForm.magasinierReception,
      userRole: 'RESPONSABLE_STOCK',
      action: 'ENTREE_ADDITIF_CHIMIQUE',
      entite: 'STOCK',
      description: `Entrée ${qte} ${currentAdditif.uniteMesure} de ${currentAdditif.nom} (Fournisseur: ${additifEntreeForm.fournisseurNom}).`
    });

    setShowAdditifEntreeModal(false);
    setPendingPrintAdditif(newAdditifMvt);
  };

  // 2. Sortie Additif vers Production
  const handleSaveAdditifSortie = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || isWorkflowRole) { alert('Action non autorisée pour ce profil.'); return; }
    if (!currentAdditif) return;

    const qte = Number(additifSortieForm.quantite);

    if (currentAdditif.stockActuel < qte) {
      alert(`Stock insuffisant : ${currentAdditif.stockActuel} ${currentAdditif.uniteMesure} disponibles.`);
      return;
    }

    const todayClean = additifSortieForm.date.replace(/-/g, '');
    const sortieNum = `DSM-ADD-${todayClean}-${Math.floor(100 + Math.random() * 900)}`;

    // Décrémenter le stock
    await db.rawMaterials.update(currentAdditif.id, {
      stockActuel: Math.max(0, currentAdditif.stockActuel - qte)
    });

    const now = new Date();
    const currentDateStr = now.toISOString().slice(0, 10);
    const currentTimeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    // Enregistrer la demande d'expression de besoin & bon de sortie officiel (Page 4 du schéma)
    const newAdditifRequest: MaterialExitRequest = {
      id: `dsm-add-${Date.now()}`,
      numeroDemande: sortieNum,
      date: additifSortieForm.date,
      heure: additifSortieForm.heure,
      mpId: currentAdditif.id,
      mpNom: currentAdditif.nom,
      quantiteKgDemandee: qte,
      shift: additifSortieForm.shift,
      ligneProduction: additifSortieForm.destination,
      demandeurNom: additifSortieForm.demandeurNom,
      motifBesoins: additifSortieForm.motifSortie,
      statut: 'APPROUVEE_DESTOCKEE',
      autorisePar: additifSortieForm.magasinierNom,
      dateAutorisation: currentDateStr,
      heureAutorisation: currentTimeStr,
      dateReception: currentDateStr,
      heureReception: currentTimeStr,
      receptionnePar: additifSortieForm.demandeurNom,
      numeroBonSortieGenere: sortieNum
    };
    await db.materialExitRequests.add(newAdditifRequest);

    // Enregistrer le mouvement d'intrant
    await db.intrantMovements.add({
      id: `intrant-mvt-${Date.now()}`,
      numeroMouvement: sortieNum,
      date: additifSortieForm.date,
      heure: additifSortieForm.heure,
      type: 'SORTIE_PRODUCTION',
      intrantId: currentAdditif.id,
      intrantReference: currentAdditif.reference,
      intrantNom: currentAdditif.nom,
      intrantCategorie: currentAdditif.categorie,
      unite: currentAdditif.unite || currentAdditif.uniteMesure || 'Kg',
      quantite: qte,
      stockAvant: currentAdditif.stockActuel,
      stockApres: Math.max(0, currentAdditif.stockActuel - qte),
      prixUnitaireFCFA: currentAdditif.coutMoyenAchatFCFA || 650,
      ligneProduction: additifSortieForm.destination,
      shiftConsommation: additifSortieForm.shift,
      observations: `Sortie demandée par ${additifSortieForm.demandeurNom} (${additifSortieForm.demandeurPoste}) : ${additifSortieForm.motifSortie}`,
      enregistrePar: additifSortieForm.magasinierNom,
      valide: true
    });

    await db.auditLogs.add({
      id: `audit-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: additifSortieForm.magasinierNom,
      userRole: 'RESPONSABLE_STOCK',
      action: 'SORTIE_ADDITIF_CHIMIQUE',
      entite: 'STOCK',
      description: `Sortie de ${qte} ${currentAdditif.uniteMesure} de ${currentAdditif.nom} pour ${additifSortieForm.destination} (${additifSortieForm.demandeurNom}).`
    });

    setShowAdditifSortieModal(false);
    setPendingPrintSortie(newAdditifRequest);
  };

  // 3. Enregistrement Cycle Recyclage Eau de Procédé en Circuit Fermé
  const handleSaveWaterRecycling = async (e: React.FormEvent) => {
    e.preventDefault();
    const volInjecte = Number(waterForm.volumeInitialInjecteM3) || 0;
    const volRecup = Number(waterForm.volumeRecupereM3) || 0;
    const volConso = Math.max(0, volInjecte - volRecup);
    const volAppoint = volConso;
    const taux = volInjecte > 0 ? Math.round((volRecup / volInjecte) * 1000) / 10 : 0;

    const cycleId = `REC-EAU-${new Date().getFullYear()}-${(waterCycles.length + 1).toString().padStart(3, '0')}`;
    const today = waterForm.date || todayStr;

    await db.waterRecyclingCycles.add({
      id: `rec-${Date.now()}`,
      numeroCycle: cycleId,
      date: today,
      heure: waterForm.heure || currentTimeStr,
      shift: 'SHIFT_UNIQUE_JOURNEE',
      ligneProduction: waterForm.ligneProduction,
      responsableNom: waterForm.responsableNom,
      volumeInitialInjecteM3: volInjecte,
      volumeRecupereM3: volRecup,
      volumeConsommeM3: volConso,
      volumeAppointNecessaireM3: volAppoint,
      tauxRecyclagePourcent: taux,
      niveauActuelBacheM3: volRecup,
      observations: waterForm.observations,
      statut: 'VALIDE'
    });

    // Mettre à jour le stock d'eau de procédé (mp-eau-08)
    const eauStock = rawMaterials.find(m => m.id === 'mp-eau-08');
    if (eauStock) {
      await db.rawMaterials.update(eauStock.id, {
        stockActuel: Math.max(0, eauStock.stockActuel - volConso)
      });
    }

    // Traçabilité Audit Log
    await db.auditLogs.add({
      id: `audit-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: waterForm.responsableNom,
      userRole: 'RESPONSABLE_PRODUCTION',
      action: 'RECYCLAGE_EAU_CIRCUIT_FERME',
      entite: 'STOCK_ADDITIF_EAU',
      description: `Cycle ${cycleId} validé : ${volInjecte} m³ injectés, ${volRecup} m³ récupérés (${taux}% recyclé). Appoint nécessaire : +${volAppoint} m³ pour la prochaine production.`
    });

    setShowWaterRecyclingModal(false);
    alert(`✅ Cycle de Recyclage Eau ${cycleId} validé avec succès !\n• Eau injectée : ${volInjecte} m³\n• Eau récupérée : ${volRecup} m³ (${taux}% recyclé)\n• Appoint nécessaire pour cycle suivant : +${volAppoint} m³`);
  };

    // Génération du rapport officiel PDF de l'état réel des stocks (MP & Additifs)
  const handleExportStockPdfReel = () => {
    const rows = rawMaterials.map(m => ({
      article: m.nom,
      unit: m.unite,
      qty: m.stockActuel.toLocaleString(),
      seuil: m.seuilSecurite ? m.seuilSecurite.toLocaleString() : '-',
      statut: m.stockActuel <= (m.seuilSecurite || 0) ? 'Alerte Seuil' : 'Conforme'
    }));
    exportStockPdf(currentTheme.hex, rows);
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-16">

      {/* ── BANDEAU DE RETOUR ET ACTIONS RAPIDES (Uniquement visible dans Matière Première ou Additifs) ── */}
      {activeSection !== 'VUE_GLOBALE' && (
        <div className="bg-white p-3 sm:p-4 rounded-3xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Bouton Retour élégant vers le Tableau de Bord Global (masqué pour Assistante/Magasinier) */}
          {!isWorkflowRole ? (
            <button
              type="button"
              onClick={() => setActiveSection('VUE_GLOBALE')}
              className="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-black text-xs sm:text-sm flex items-center gap-2 transition-all self-start sm:self-auto cursor-pointer group shadow-xs"
            >
              <span className="text-base group-hover:-translate-x-1 transition-transform">←</span>
              <span>Retour au Tableau de Bord Global</span>
            </button>
          ) : (
            <div className="px-3.5 py-2 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 font-black text-xs flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-600" />
              <span>Espace Workflow Besoins &amp; Sorties Magasin</span>
            </div>
          )}

          {/* Titre contextuel & Indicateur de section */}
          <div className="flex items-center gap-2">
            {activeSection === 'MATIERE_PREMIERE' ? (
              <span className="px-3.5 py-1.5 rounded-xl bg-amber-100 text-amber-950 font-black text-xs flex items-center gap-2 border border-amber-300">
                <Boxes className="w-4 h-4 text-amber-700" />
                <span>Matière Première (Papiers & Cartons)</span>
                <span className="px-1.5 py-0.5 rounded-full bg-slate-900 text-amber-400 text-[10px]">
                  {stockActuelCartonKg.toLocaleString()} kg
                </span>
              </span>
            ) : (
              <span className="px-3.5 py-1.5 rounded-xl bg-indigo-100 text-indigo-950 font-black text-xs flex items-center gap-2 border border-indigo-300">
                <Droplets className="w-4 h-4 text-indigo-700" />
                <span>Matières Additifs Chimiques</span>
                <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px]">
                  {listeAdditifs.length} intrants
                </span>
              </span>
            )}
          </div>

          {/* Boutons d'Action Rapide Dédiés (+ Entrée / - Sortie) — masqués en lecture seule et pour Assistante/Magasinier */}
          {!isReadOnly && !isWorkflowRole && (
            <div className="flex items-center gap-2 shrink-0">
              {activeSection === 'MATIERE_PREMIERE' ? (
                <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setShowMpSortieModal(true)}
                    className="px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                  >
                    <Minus className="w-4 h-4 text-red-500 shrink-0" />
                    <span>Sortie Pulpeur</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMpEntreeModal(true)}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>+ Réception Quai</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setShowAdditifSortieModal(true)}
                    className="px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                  >
                    <Minus className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Expression des Besoins Additifs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAdditifEntreeModal(true)}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>+ Achat Additif</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          VUE D'ACCUEIL GLOBALE (DÈS LE CLIC SUR LE MODULE STOCK & MATIÈRE)
          TABLEAU DE BORD GLOBAL TOUT EN HAUT AVEC SEUILS D'ALERTE,
          SUIVI DES BOUTONS MATIÈRE PREMIÈRE ET ADDITIFS,
          SUIVI DE L'HISTORIQUE CONSOLIDÉ DES ENTRÉES/SORTIES ET DES AUDITS
          ══════════════════════════════════════════════════════════════════════ */}
      {activeSection === 'VUE_GLOBALE' && (
        <div className="space-y-6">
          {/* Bandeau d'en-tête & Export PDF officiel des stocks */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-3xl border border-slate-200 shadow-sm">
            <div>
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Boxes className="w-5 h-5 text-orange-500" />
                Magasin Central des Matières Premières & Intrants
              </h2>
              <p className="text-xs text-slate-500">
                Supervision consolidée des stocks, seuils de sécurité, valorisation et mouvements quai / usine
              </p>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={handleExportStockPdfReel}
                className="px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-2 shadow-md transition-all active:scale-95 cursor-pointer"
                title="Exporter l'inventaire officiel de tous les stocks en PDF"
              >
                <Printer className="w-4 h-4 text-amber-400" />
                <span>Rapport d'Inventaire PDF</span>
              </button>
            </div>
          </div>

          {/* 1. TABLEAU DE BORD GLOBAL DES MATIÈRES PREMIÈRES ET ADDITIFS AVEC SEUILS D'ALERTE */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            
            {/* Matière Première (Cartons & Papiers) */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Matière Première (OCC)
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  cartonEnAlerte ? 'bg-red-100 text-red-700 animate-pulse' : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {cartonEnAlerte ? '⚠️ Seuil Alerte' : '✓ Stock Conforme'}
                </span>
              </div>
              <div>
                <div className="text-2xl font-black text-slate-900">
                  {stockActuelCartonKg.toLocaleString()} <span className="text-xs font-bold text-slate-500">kg</span>
                </div>
                <div className="mt-2 text-xs flex items-center justify-between text-slate-500">
                  <span>Seuil de sécurité :</span>
                  <strong className="text-slate-800">{cartonExploitableStock?.seuilSecurite || 8000} kg</strong>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-1.5">
                  <div 
                    className={`h-full rounded-full ${cartonEnAlerte ? 'bg-red-500' : 'bg-amber-500'}`}
                    style={{ width: `${Math.min(100, (stockActuelCartonKg / (cartonExploitableStock?.seuilSecurite || 8000)) * 50)}%` }}
                  />
                </div>
                <span className="text-[11px] text-slate-400 block mt-1">
                  Valeur : {valeurTotaleStockMatiereFCFA.toLocaleString()} FCFA
                </span>
              </div>
            </div>

            {/* Matières Additifs Chimiques */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Additifs Chimiques
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  additifsEnAlerte.length > 0 ? 'bg-red-100 text-red-700' : 'bg-indigo-100 text-indigo-800'
                }`}>
                  {additifsEnAlerte.length > 0 ? `${additifsEnAlerte.length} sous le seuil` : '6 / 6 Opérationnels'}
                </span>
              </div>
              <div>
                <div className="text-2xl font-black text-indigo-950">
                  {totalKgLitresTousAdditifs.toLocaleString()} <span className="text-xs font-bold text-slate-500">kg / L</span>
                </div>
                <div className="mt-2 text-xs flex items-center justify-between text-slate-500">
                  <span>Additifs en vigilance :</span>
                  <strong className="text-amber-700">{additifsEnVigilance.length}</strong>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-1.5">
                  <div 
                    className="h-full rounded-full bg-indigo-500"
                    style={{ width: `${Math.min(100, ((6 - additifsEnAlerte.length) / 6) * 100)}%` }}
                  />
                </div>
                <span className="text-[11px] text-slate-400 block mt-1">
                  Valeur : {valeurGlobaleTousAdditifsFCFA.toLocaleString()} FCFA
                </span>
              </div>
            </div>

            {/* Seuil d'Alerte et État Usine */}
            <div className={`p-5 rounded-3xl border shadow-sm flex flex-col justify-between ${
              totalAlertesCritiques > 0 ? 'bg-red-50/60 border-red-200' : 'bg-emerald-50/60 border-emerald-200'
            }`}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Statut Global des Alertes
                </span>
                <ShieldAlert className={`w-5 h-5 ${totalAlertesCritiques > 0 ? 'text-red-600' : 'text-emerald-600'}`} />
              </div>
              <div>
                <div className={`text-2xl font-black ${totalAlertesCritiques > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                  {totalAlertesCritiques > 0 ? `${totalAlertesCritiques} Alerte${totalAlertesCritiques > 1 ? 's' : ''}` : '0 Alerte Critique'}
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {totalAlertesCritiques > 0 
                    ? 'Attention : réapprovisionnement nécessaire pour éviter toute rupture sur ligne.'
                    : 'Tous les stocks respectent les seuils minimaux de sécurité de production.'}
                </p>
                <div className="mt-2 text-[11px] font-bold text-slate-700">
                  Couverture usine estimée : ~{(stockActuelCartonKg / 388.5).toFixed(1)} jours
                </div>
              </div>
            </div>

            {/* Valeur Totale Consolidée du Stock */}
            <div className="bg-gradient-to-br from-slate-900 to-indigo-950 p-5 rounded-3xl text-white shadow-md flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                  Valorisation Totale
                </span>
                <DollarSign className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <div className="text-2xl font-black text-white">
                  {valeurTotaleConsolideeFCFA.toLocaleString()} <span className="text-xs font-bold text-slate-400">FCFA</span>
                </div>
                <div className="mt-2 pt-2 border-t border-white/10 text-xs text-slate-300 space-y-0.5">
                  <div className="flex justify-between">
                    <span>Matières 1ères :</span>
                    <strong className="text-white">{valeurTotaleStockMatiereFCFA.toLocaleString()} FCFA</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Additifs :</span>
                    <strong className="text-indigo-300">{valeurGlobaleTousAdditifsFCFA.toLocaleString()} FCFA</strong>
                  </div>
                </div>
              </div>
            </div>

          </div>

          {/* TABLEAU RÉCAPITULATIF DES SEUILS D'ALERTE PAR PRODUIT */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-5 overflow-hidden">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-black text-slate-900">
                  Surveillance des Seuils d'Alerte (Matières Premières & 6 Additifs)
                </h3>
              </div>
              <span className="text-xs text-slate-500 font-bold">
                7 matières surveillées
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Carton */}
              <div className={`p-3.5 rounded-2xl border transition-all ${
                cartonEnAlerte ? 'bg-red-50/70 border-red-300' : 'bg-slate-50 border-slate-200'
              }`}>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-900 truncate">Carton OCC</span>
                  <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${
                    cartonEnAlerte ? 'bg-red-600 text-white' : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {cartonEnAlerte ? 'ALERTE' : 'OK'}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-base font-black text-slate-900">{stockActuelCartonKg.toLocaleString()} kg</span>
                  <span className="text-[10px] text-slate-500">Seuil: {cartonExploitableStock?.seuilSecurite || 8000} kg</span>
                </div>
              </div>

              {/* Les 6 additifs */}
              {listeAdditifs.map(a => {
                const isUnder = a.stockActuel <= a.seuilSecurite;
                const ratio = a.seuilSecurite > 0 ? (a.stockActuel / (a.seuilSecurite * 2)) : 1;
                const isVigilance = !isUnder && ratio <= 0.40;
                return (
                  <div key={a.id} className={`p-3.5 rounded-2xl border transition-all ${
                    isUnder ? 'bg-red-50/70 border-red-300' : isVigilance ? 'bg-amber-50/70 border-amber-300' : 'bg-slate-50 border-slate-200'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-900 truncate" title={a.nom}>{a.nom}</span>
                      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${
                        isUnder ? 'bg-red-600 text-white' : isVigilance ? 'bg-amber-500 text-slate-950' : 'bg-indigo-100 text-indigo-800'
                      }`}>
                        {isUnder ? 'ALERTE' : isVigilance ? 'VIGILANCE' : 'OK'}
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="text-base font-black text-slate-900">{a.stockActuel.toLocaleString()} {a.uniteMesure || a.unite}</span>
                      <span className="text-[10px] text-slate-500">Seuil: {a.seuilSecurite} {a.uniteMesure || a.unite}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. LES DEUX GRANDS BOUTONS DE NAVIGATION DÉDIÉE : MATIÈRE PREMIÈRE & ADDITIFS */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            {/* Bouton Grand Format : Matière Première */}
            <div 
              onClick={() => { setActiveSection('MATIERE_PREMIERE'); setActiveMpTab('DASHBOARD'); }}
              className="p-5 sm:p-6 rounded-3xl border-2 border-amber-200 bg-gradient-to-br from-amber-50/70 via-white to-amber-100/30 hover:shadow-lg transition-all cursor-pointer group flex flex-col justify-between"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-3.5 rounded-2xl bg-amber-500 text-slate-950 shadow-md group-hover:scale-105 transition-transform">
                    <Boxes className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900 group-hover:text-amber-800 transition-colors">
                      Matière Première (Papiers & Cartons)
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Balles de carton recyclé (OCC), réceptions fournisseurs, collecte usine, triage et alimentation du pulpeur.
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-5 h-5 text-amber-700 group-hover:translate-x-1.5 transition-transform shrink-0" />
              </div>

              <div className="mt-4 pt-4 border-t border-amber-200/60 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">
                  Stock net : <strong className="text-slate-900">{stockActuelCartonKg.toLocaleString()} kg</strong>
                </span>
                <span className="text-amber-800 font-black">
                  Accéder à l'espace dédié →
                </span>
              </div>
            </div>

            {/* Bouton Grand Format : Matières Additifs */}
            <div 
              onClick={() => { setActiveSection('ADDITIFS'); setActiveAdditifTab('DASHBOARD'); }}
              className="p-5 sm:p-6 rounded-3xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-indigo-100/30 hover:shadow-lg transition-all cursor-pointer group flex flex-col justify-between"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-3.5 rounded-2xl bg-indigo-600 text-white shadow-md group-hover:scale-105 transition-transform">
                    <Droplets className="w-6 h-6 text-sky-300" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900 group-hover:text-indigo-800 transition-colors">
                      Matières Additifs Chimiques
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Amidon cationique, Colle AKD, CMC, Talc, Anti-mousse et Eau de procédé pour l'incorporation en cuve.
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-5 h-5 text-indigo-700 group-hover:translate-x-1.5 transition-transform shrink-0" />
              </div>

              <div className="mt-4 pt-4 border-t border-indigo-200/60 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">
                  Volume total : <strong className="text-slate-900">{totalKgLitresTousAdditifs.toLocaleString()} kg/L</strong>
                </span>
                <span className="text-indigo-800 font-black">
                  Accéder à l'espace dédié →
                </span>
              </div>
            </div>

          </div>

          {/* 3. HISTORIQUE CONSOLIDÉ DES ENTRÉES ET SORTIES (TOUS FLUX COMBINÉS) */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5 text-indigo-600" />
                  <h3 className="text-base font-black text-slate-900">
                    Historique Consolidé des Entrées & Sorties
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Toutes les réceptions, achats, tris et sorties de matières premières et d'additifs en temps réel
                </p>
              </div>

              {/* Filtres de flux */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {/* Recherche */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fluxSearchQuery}
                    onChange={e => setFluxSearchQuery(e.target.value)}
                    placeholder="Filtrer un flux..."
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs w-36 sm:w-44 focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>

                {/* Filtre Type */}
                <select
                  value={fluxFilterType}
                  onChange={e => setFluxFilterType(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50 cursor-pointer"
                >
                  <option value="TOUS">Tous les types (E/S)</option>
                  <option value="ENTREE">Entrées uniquement</option>
                  <option value="SORTIE">Sorties uniquement</option>
                </select>

                {/* Filtre Catégorie */}
                <select
                  value={fluxFilterCategory}
                  onChange={e => setFluxFilterCategory(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50 cursor-pointer"
                >
                  <option value="TOUS">Toutes matières</option>
                  <option value="MATIERE_PREMIERE">Matière Première (Cartons)</option>
                  <option value="ADDITIFS">Additifs Chimiques</option>
                </select>

                <button
                  type="button"
                  onClick={() => exportUnifiedMovementsJournalPdf(filteredUnifiedMovements, "Historique Consolidé des Flux", currentTheme.hex)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 font-bold text-xs inline-flex items-center gap-1.5 border border-indigo-200 cursor-pointer shadow-xs transition-all"
                  title="Imprimer l'historique consolidé A4"
                >
                  <Printer className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Imprimer Flux A4</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-5">Date</th>
                    <th className="py-3 px-4">Flux</th>
                    <th className="py-3 px-4">Catégorie</th>
                    <th className="py-3 px-4">Article / Matière</th>
                    <th className="py-3 px-4 text-center">Quantité</th>
                    <th className="py-3 px-4">Origine / Destination</th>
                    <th className="py-3 px-4">Intervenant</th>
                    <th className="py-3 px-4 text-right">Valeur Estimée</th>
                    <th className="py-3 px-4 text-right">Impression</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredUnifiedMovements.slice(0, 30).map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-5 whitespace-nowrap text-slate-700 font-bold">
                        {m.date} {m.heure && <span className="text-[10px] text-slate-400">({m.heure})</span>}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black inline-flex items-center gap-1 ${
                          m.typeFlux === 'ENTREE' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                        }`}>
                          {m.typeFlux === 'ENTREE' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
                          {m.typeFlux}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`text-[11px] font-bold ${
                          m.categorie === 'MATIERE_PREMIERE' ? 'text-amber-800' : 'text-indigo-800'
                        }`}>
                          {m.categorie === 'MATIERE_PREMIERE' ? 'Matière 1ère' : 'Additif'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-black text-slate-900">
                        {m.articleNom}
                      </td>
                      <td className="py-3 px-4 text-center font-black text-slate-900 whitespace-nowrap">
                        {m.quantite.toLocaleString()} <span className="text-[10px] font-bold text-slate-500">{m.unite}</span>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {m.tiers}
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        {m.intervenant}
                      </td>
                      <td className="py-3 px-4 text-right font-black text-slate-800 whitespace-nowrap">
                        {m.valeurFCFA ? `${m.valeurFCFA.toLocaleString()} FCFA` : '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => exportStockMovementPdf({
                            id: m.id,
                            date: m.date,
                            heure: m.heure,
                            type: m.typeFlux === 'ENTREE' ? 'ENTREE_RECEPTION' : 'SORTIE_PULPEUR',
                            articleType: m.categorie === 'MATIERE_PREMIERE' ? 'MATIERE_PREMIERE' : 'PRODUIT_FINI',
                            articleId: m.id,
                            articleNom: m.articleNom,
                            quantite: m.quantite,
                            unite: m.unite,
                            responsable: m.intervenant,
                            motif: `${m.tiers} — ${m.motif}`
                          }, currentTheme.hex)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-[10px] inline-flex items-center gap-1 border border-indigo-200 cursor-pointer shadow-xs transition-all"
                          title="Imprimer ce flux A4"
                        >
                          <Printer className="w-3 h-3 text-indigo-600" />
                          <span>Fiche A4</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredUnifiedMovements.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 text-xs">
                        Aucun mouvement correspondant aux critères sélectionnés.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 4. TOUS LES AUDITS DU STOCK ET DES MATIÈRES (TRAÇABILITÉ TOTALE) */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  <h3 className="text-base font-black text-slate-900">
                    Registre des Audits & Traçabilité (Stock & Matières)
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Journal officiel de sécurité CDC : enregistrement de chaque opération, intervenant, date et justification
                </p>
              </div>

              {/* Filtres des audits */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={auditSearchQuery}
                    onChange={e => setAuditSearchQuery(e.target.value)}
                    placeholder="Rechercher dans l'audit..."
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs w-44 sm:w-56 focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <select
                  value={auditActionFilter}
                  onChange={e => setAuditActionFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50 cursor-pointer"
                >
                  <option value="TOUTES">Toutes les actions d'audit</option>
                  {availableAuditActions.map(act => (
                    <option key={act} value={act}>{act}</option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => exportAuditRegisterPdf(filteredStockAudits, "Registre d'Audit - Stock & Matières (Vue Globale)", currentTheme.hex)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                  title="Exporter le registre complet des audits en PDF A4"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  <span>Imprimer Registre A4</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-5">Date & Heure</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Entité</th>
                    <th className="py-3 px-4">Utilisateur / Rôle</th>
                    <th className="py-3 px-5">Description & Observations</th>
                    <th className="py-3 px-4 text-right">Impression</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredStockAudits.slice(0, 30).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-5 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900">
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>{new Date(log.timestamp).toLocaleDateString('fr-FR')}</span>
                        </div>
                        <span className="text-[10px] text-slate-400">
                          à {new Date(log.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-800 border border-slate-200">
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-indigo-700 font-bold">
                        {log.entite}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-bold text-slate-900">{log.userNom}</span>
                        {log.userRole && (
                          <span className="block text-[10px] text-slate-400">{log.userRole}</span>
                        )}
                      </td>
                      <td className="py-3 px-5 text-slate-700 leading-relaxed">
                        {log.description}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => exportAuditLogPdf(log, currentTheme.hex)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] inline-flex items-center gap-1 transition-all border border-slate-200 cursor-pointer shadow-xs"
                          title="Imprimer cette fiche d'audit en A4"
                        >
                          <Printer className="w-3 h-3 text-slate-600" />
                          <span>Fiche A4</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredStockAudits.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                        Aucun événement d'audit enregistré pour ces critères.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}
      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 1 : MATIÈRE PREMIÈRE (PAPIERS & CARTONS RECYCLÉS)
          ══════════════════════════════════════════════════════════════════════ */}
      {activeSection === 'MATIERE_PREMIERE' && (
        <div className="space-y-6">

          {/* ── SOUS-ONGLETS MATIÈRE PREMIÈRE (TABLEAU DE BORD, ACTIVITÉS, AUDITS) ── */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto no-scrollbar w-full">
            {!isWorkflowRole && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveMpTab('DASHBOARD')}
                  className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeMpTab === 'DASHBOARD'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Tableau de Bord</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMpTab('ETAT_ET_HISTORIQUE')}
                  className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeMpTab === 'ETAT_ET_HISTORIQUE'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Entrées / Sorties & Mouvements</span>
                  <span className="sm:hidden">Flux & Mouvements</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMpTab('TRIAGE_EN_COURS')}
                  className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeMpTab === 'TRIAGE_EN_COURS'
                      ? 'bg-amber-500 text-slate-950 shadow-md'
                      : receptionsEnAttenteTri.length > 0 
                        ? 'bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200' 
                        : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <Scissors className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Tableau 2 : Phase de Triage Obligatoire</span>
                  <span className="sm:hidden">T2 : Triage</span>
                  {receptionsEnAttenteTri.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-red-600 text-white font-black animate-pulse shrink-0">
                      {receptionsEnAttenteTri.length} à trier
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMpTab('COUT_ET_VALEUR')}
                  className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeMpTab === 'COUT_ET_VALEUR'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <DollarSign className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="hidden sm:inline">Tableau 3 : Coût & Valeur du Stock</span>
                  <span className="sm:hidden">T3 : Coût</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMpTab('SORTIES_PRODUCTION')}
                  className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeMpTab === 'SORTIES_PRODUCTION'
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Expression de Besoin & Sorties Prod ({materialExitRequests.length})</span>
                  <span className="sm:hidden">Sorties ({materialExitRequests.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMpTab('AUDITS')}
                  className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeMpTab === 'AUDITS'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Audits & Traçabilité</span>
                </button>
              </>
            )}

            {/* Onglet Workflow Besoins — toujours visible (rôles ASSISTANTE et MAGASINIER atterrissent ici en priorité) */}
            <button
              type="button"
              onClick={() => setActiveMpTab('WORKFLOW_BESOINS')}
              className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeMpTab === 'WORKFLOW_BESOINS'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-300'
              }`}
            >
              <Bell className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                Workflow Besoins ({materialExitRequests.filter(r => r.statut === 'EN_ATTENTE_AUTORISATION' || r.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE').length} en attente)
              </span>
              <span className="sm:hidden">Besoins ({materialExitRequests.filter(r => r.statut === 'EN_ATTENTE_AUTORISATION' || r.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE').length})</span>
            </button>
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              TABLEAU DE BORD DÉDIÉ : MATIÈRE PREMIÈRE (PAPIERS & CARTONS)
              ══════════════════════════════════════════════════════════════════ */}
          {activeMpTab === 'DASHBOARD' && (
            <div className="space-y-6">
              
          {/* Cartouches Indicateurs Clés Matière Première */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            
            {/* Stock Exploitable Réel */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Stock Exploitable (Net après Tri)
                </span>
                <div className="text-2xl font-black text-emerald-700 mt-1">
                  {stockActuelCartonKg.toLocaleString()} <span className="text-xs font-bold text-slate-500">kg</span>
                </div>
                <span className="text-[11px] text-slate-500 font-medium block mt-0.5">
                  ≈ {(stockActuelCartonKg / 388.5).toFixed(1)} jours de couverture usine
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="w-6 h-6" />
              </div>
            </div>

            {/* En attente de Triage */}
            <div className={`p-5 rounded-3xl border shadow-sm flex items-center justify-between transition-all ${
              receptionsEnAttenteTri.length > 0 ? 'bg-amber-50/70 border-amber-200' : 'bg-white border-slate-200'
            }`}>
              <div>
                <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider block">
                  En Attente de Triage
                </span>
                <div className="text-2xl font-black text-amber-900 mt-1">
                  {totalKgEnAttenteTri.toLocaleString()} <span className="text-xs font-bold text-amber-700">kg</span>
                </div>
                <span className="text-[11px] text-amber-700 font-bold block mt-0.5">
                  {receptionsEnAttenteTri.length} réception(s) à trier obligatoirement
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-amber-100 text-amber-800">
                <Scissors className="w-6 h-6" />
              </div>
            </div>

            {/* Sorties vers Pulpeur */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Sorties vers Pulpeur (Cumul)
                </span>
                <div className="text-2xl font-black text-slate-900 mt-1">
                  {totalSortiesPulpeurKg.toLocaleString()} <span className="text-xs font-bold text-slate-500">kg</span>
                </div>
                <span className="text-[11px] text-indigo-600 font-bold block mt-0.5">
                  Ligne de moulage Shuliy
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-indigo-50 text-indigo-600">
                <ArrowRight className="w-6 h-6" />
              </div>
            </div>

            {/* Coût Moyen Pondéré Réel */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Coût Moyen Pondéré (PMP)
                </span>
                <div className="text-2xl font-black text-slate-900 mt-1">
                  ~{coutMoyenPondereKg} <span className="text-xs font-bold text-slate-500">FCFA / kg</span>
                </div>
                <span className="text-[11px] text-emerald-700 font-bold block mt-0.5">
                  Valeur stock : {valeurTotaleStockMatiereFCFA.toLocaleString()} FCFA
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-slate-100 text-slate-700">
                <DollarSign className="w-6 h-6" />
              </div>
            </div>

          </div>

          {/* ── WORKFLOW INDUSTRIEL : LES 3 ÉTAPES CLÉS DE LA MATIÈRE PREMIÈRE ── */}
          <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3 px-1">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                Cycle Opérationnel Usine BS Alvéoles : De la Réception Quai au Pulpeur
              </span>
              <span className="text-xs font-bold text-slate-600">
                Norme Qualité : Humidité &lt; 14% • Tri physique obligatoire
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Étape 1 */}
              <div 
                onClick={() => { setActiveMpTab('ETAT_ET_HISTORIQUE'); setShowMpEntreeModal(true); }}
                className="p-3.5 rounded-2xl border-2 border-blue-200 bg-blue-50/50 hover:bg-blue-50 cursor-pointer transition-all flex items-center justify-between group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-blue-600 text-white font-black text-xs flex items-center justify-center shadow-sm">
                    1
                  </div>
                  <div>
                    <span className="block text-xs font-black text-slate-900 group-hover:text-blue-700">
                      Réception & Pesée Quai
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium">
                      Fournisseur ou Collecte usine • Pesée pont-bascule
                    </span>
                  </div>
                </div>
                <Plus className="w-4 h-4 text-blue-600 group-hover:scale-125 transition-transform" />
              </div>

              {/* Étape 2 : Triage Obligatoire */}
              <div 
                onClick={() => setActiveMpTab('TRIAGE_EN_COURS')}
                className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all flex items-center justify-between group ${
                  receptionsEnAttenteTri.length > 0 
                    ? 'border-amber-400 bg-amber-50 hover:bg-amber-100/80 shadow-sm animate-pulse'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-xl font-black text-xs flex items-center justify-center shadow-sm ${
                    receptionsEnAttenteTri.length > 0 ? 'bg-amber-500 text-slate-950' : 'bg-slate-300 text-slate-700'
                  }`}>
                    2
                  </div>
                  <div>
                    <span className="block text-xs font-black text-slate-900 group-hover:text-amber-800">
                      Triage Physique Obligatoire
                    </span>
                    <span className="text-[10px] text-amber-800 font-bold">
                      {receptionsEnAttenteTri.length > 0 
                        ? `${receptionsEnAttenteTri.length} lot(s) (${totalKgEnAttenteTri.toLocaleString()} kg) à trier`
                        : 'Tous les lots sont triés et validés'
                      }
                    </span>
                  </div>
                </div>
                <Scissors className={`w-4 h-4 ${receptionsEnAttenteTri.length > 0 ? 'text-amber-700' : 'text-slate-400'}`} />
              </div>

              {/* Étape 3 : Stock Net Exploitable vers Pulpeur */}
              <div 
                onClick={() => { setActiveMpTab('ETAT_ET_HISTORIQUE'); setShowMpSortieModal(true); }}
                className="p-3.5 rounded-2xl border-2 border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50 cursor-pointer transition-all flex items-center justify-between group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white font-black text-xs flex items-center justify-center shadow-sm">
                    3
                  </div>
                  <div>
                    <span className="block text-xs font-black text-slate-900 group-hover:text-emerald-700">
                      Stock Net & Alimentation Pulpeur
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium">
                      {stockActuelCartonKg.toLocaleString()} kg exploitables pour ligne Shuliy
                    </span>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-emerald-600 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          </div>

          {/* Bandeau d'Alerte Triage si des lots attendent */}
          {receptionsEnAttenteTri.length > 0 && (
            <div className="p-4 rounded-3xl bg-amber-50 border-2 border-amber-300 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-200 text-amber-900 shrink-0">
                  <AlertOctagon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-amber-950 uppercase tracking-wider">
                    {receptionsEnAttenteTri.length} Réception(s) en Attente de Triage ({totalKgEnAttenteTri.toLocaleString()} kg bruts)
                  </h4>
                  <p className="text-xs text-amber-800 mt-0.5">
                    La matière brute ne rejoint le stock utile qu'une fois triée. Accédez à l'espace de tri pour séparer le carton conforme des rebuts inexploitables.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveMpTab('TRIAGE_EN_COURS')}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shrink-0 shadow-md flex items-center gap-1.5"
              >
                <Scissors className="w-4 h-4" />
                Ouvrir l'Espace Triage ({receptionsEnAttenteTri.length}) →
              </button>
            </div>
          )}



              
              {/* Actions Rapides Spécifiques Matière Première */}
              <div className="bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 p-5 rounded-3xl text-slate-950 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] font-black uppercase tracking-wider text-amber-950/80 block">
                    Gestion des Opérations Directes
                  </span>
                  <h3 className="text-xl font-black text-slate-950 mt-0.5">
                    Matière Première (Carton Ondulé Recyclé - OCC)
                  </h3>
                  <p className="text-xs text-amber-950/90 mt-1 max-w-xl">
                    Enregistrez les entrées brutes au pont-bascule, traitez les réceptions en cours de tri ou déclenchez les sorties vers le pulpeur.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowMpSortieModal(true)}
                    className="px-4 py-2.5 rounded-2xl bg-white text-red-700 hover:bg-red-50 font-black text-xs shadow-sm flex items-center gap-1.5 transition-all"
                  >
                    <Minus className="w-4 h-4 text-red-600" />
                    <span>- Sortie Pulpeur</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMpEntreeModal(true)}
                    className="px-4 py-2.5 rounded-2xl bg-slate-950 hover:bg-slate-900 text-white font-black text-xs shadow-md flex items-center gap-1.5 transition-all"
                  >
                    <Plus className="w-4 h-4 text-amber-400" />
                    <span>+ Réception Quai</span>
                  </button>
                </div>
              </div>

              {/* Synthèse des Activités Récentes MP */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
                  <span className="text-[11px] font-bold text-slate-400 uppercase">Réceptions Quai (Cumul)</span>
                  <div className="text-xl font-black text-slate-900 mt-1">
                    {receptions.length} livraisons
                  </div>
                  <span className="text-[11px] text-slate-500 block mt-1">
                    Total brut : {receptions.reduce((s, r) => s + r.quantiteBruteReceptionneeKg, 0).toLocaleString()} kg
                  </span>
                </div>

                <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
                  <span className="text-[11px] font-bold text-slate-400 uppercase">Taux de Rebut après Tri</span>
                  <div className="text-xl font-black text-amber-700 mt-1">
                    {totalConformeTrieKg + totalRejetTrieKg > 0 
                      ? `${((totalRejetTrieKg / (totalConformeTrieKg + totalRejetTrieKg)) * 100).toFixed(1)}%`
                      : '0%'}
                  </div>
                  <span className="text-[11px] text-slate-500 block mt-1">
                    Rebuts : {totalRejetTrieKg.toLocaleString()} kg déclassés
                  </span>
                </div>

                <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
                  <span className="text-[11px] font-bold text-slate-400 uppercase">Demandes Sortie Pulpeur</span>
                  <div className="text-xl font-black text-red-700 mt-1">
                    {materialExitRequests.length} bons émis
                  </div>
                  <span className="text-[11px] text-slate-500 block mt-1">
                    Volume : {totalSortiesPulpeurKg.toLocaleString()} kg livrés
                  </span>
                </div>
              </div>

            </div>
          )}

          {/* ──────────────────────────────────────────────────────────────────
              TABLEAU 1 : ÉTAT DE STOCK & HISTORIQUE DES MOUVEMENTS (ENTRÉES & SORTIES)
              ────────────────────────────────────────────────────────────────── */}
          {activeMpTab === 'ETAT_ET_HISTORIQUE' && (
            <div className="space-y-4">
              
              {/* Journal Exhaustif des Mouvements (Entrées et Sorties) */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">
                      Historique des Mouvements de Matière Première (Entrées & Sorties)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Traçabilité intégrale : Entrées brutes, validation de triage et sorties pulpeur
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-xl">
                      {movements.length} mouvements enregistrés
                    </span>
                    <button
                      type="button"
                      onClick={() => exportStockMovementsJournalPdf(movements, "Historique des Mouvements de Matière Première", currentTheme.hex)}
                      className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs inline-flex items-center gap-1.5 border border-amber-200 cursor-pointer shadow-xs transition-all"
                      title="Imprimer le registre complet des mouvements A4"
                    >
                      <Printer className="w-3.5 h-3.5 text-amber-600" />
                      <span>Imprimer Registre A4</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                      <tr>
                        <th className="py-3 px-5">Date & Réf</th>
                        <th className="py-3 px-4">Type de Mouvement</th>
                        <th className="py-3 px-4">Provenance / Destination</th>
                        <th className="py-3 px-4 text-center">Quantité (kg)</th>
                        <th className="py-3 px-4">Intervenant / Demandeur</th>
                        <th className="py-3 px-4">Motif & Observations</th>
                        <th className="py-3 px-5 text-center">Statut</th>
                        <th className="py-3 px-4 text-right">Impression</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {movements.map(m => {
                        const isRejet = m.type === 'TRI_NON_CONFORME_REJET';
                        const isEntree = m.type.includes('ENTREE') || m.type.includes('RECEPTION') || (m.type.includes('CONFORME') && !isRejet);
                        const isSortie = m.type.includes('SORTIE') || isRejet;
                        let heureAffichee = m.heure;
                        if (!heureAffichee && m.id) {
                          const idTs = Number(m.id.split('-').pop());
                          if (idTs && !isNaN(idTs) && idTs > 1700000000000) {
                            try {
                              heureAffichee = new Date(idTs).toTimeString().slice(0, 5);
                            } catch (_) {}
                          }
                        }
                        return (
                          <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3.5 px-5">
                              <span className="font-bold text-slate-900 font-mono text-[11px]">{m.id.slice(0, 15)}</span>
                              <div className="text-[10px] text-slate-500 font-medium">
                                {m.date} {heureAffichee ? `à ${heureAffichee}` : ''}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black ${
                                m.type === 'SORTIE_PULPEUR' ? 'bg-red-100 text-red-800' :
                                m.type === 'TRI_CONFORME_EXPLOITABLE' ? 'bg-emerald-100 text-emerald-800' :
                                m.type === 'TRI_NON_CONFORME_REJET' ? 'bg-rose-100 text-rose-800' :
                                'bg-blue-100 text-blue-800'
                              }`}>
                                {isSortie ? <ArrowUpRight className={`w-3 h-3 ${isRejet ? 'text-rose-600' : 'text-red-600'}`} /> : <ArrowDownRight className="w-3 h-3 text-emerald-600" />}
                                {m.type === 'SORTIE_PULPEUR' ? 'Sortie Pulpeur' :
                                 m.type === 'TRI_CONFORME_EXPLOITABLE' ? 'Tri Conforme (Entrée Stock)' :
                                 m.type === 'TRI_NON_CONFORME_REJET' ? 'Rebut Tri Déclassé' :
                                 'Entrée Brute Réception'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 font-bold text-slate-800">
                              {m.articleNom}
                            </td>
                            <td className="py-3.5 px-4 text-center font-black text-sm">
                              <span className={isRejet ? 'text-rose-600' : isSortie ? 'text-red-600' : 'text-emerald-700'}>
                                {isSortie ? `-${m.quantite.toLocaleString()} kg` : `+${m.quantite.toLocaleString()} kg`}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-slate-700">
                              {m.responsable}
                            </td>
                            <td className="py-3.5 px-4 text-slate-500 max-w-[240px] truncate">
                              {m.motif}
                            </td>
                            <td className="py-3.5 px-5 text-center">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                                Validé
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => exportStockMovementPdf(m, currentTheme.hex)}
                                className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold text-[10px] inline-flex items-center gap-1 border border-sky-200 cursor-pointer shadow-xs transition-all"
                                title="Imprimer le bon de mouvement A4"
                              >
                                <Printer className="w-3 h-3 text-sky-600" />
                                <span>Fiche A4</span>
                              </button>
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

          {/* ──────────────────────────────────────────────────────────────────
              TABLEAU 2 : PHASE DE TRIAGE OBLIGATOIRE (SÉPARATION NET EXPLOITABLE VS REBUTS)
              ────────────────────────────────────────────────────────────────── */}
          {activeMpTab === 'TRIAGE_EN_COURS' && (
            <div className="space-y-6 animate-fadeIn">
              
              {/* Bannière Pédagogique Qualité */}
              <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-slate-900 rounded-3xl p-6 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black shadow-sm">
                    <Scissors className="w-3.5 h-3.5" />
                    DIRECTIVE QUALITÉ USINE STRICTE
                  </div>
                  <h3 className="text-xl font-black tracking-tight">
                    Phase de Triage Obligatoire des Matières Premières
                  </h3>
                  <p className="text-xs text-amber-100 max-w-2xl leading-relaxed">
                    Toute livraison ou collecte déchargée sur quai doit impérativement faire l'objet d'un triage physique sur table avant admission au pulpeur. La matière conforme intègre le stock exploitable net, tandis que les matières souillées (plastiques, métaux, humidité &gt; 14%) sont isolées en rebuts.
                  </p>
                </div>
                <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/20 text-center shrink-0 min-w-[180px]">
                  <span className="text-[11px] text-amber-200 uppercase tracking-wider block font-bold">Lots en attente</span>
                  <div className="text-3xl font-black text-amber-300 mt-1">{receptionsEnAttenteTri.length}</div>
                  <span className="text-[11px] text-white/90 font-bold">{totalKgEnAttenteTri.toLocaleString()} kg bruts</span>
                </div>
              </div>

              {/* 1. SECTION DES LOTS EN ATTENTE DE TRIAGE */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-amber-500 animate-ping"></span>
                      Lots Bruts Réceptionnés en Attente de Tri ({receptionsEnAttenteTri.length})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Cliquer sur "Effectuer le Triage Physique" pour enregistrer la pesée nette conforme et isoler les rebuts.
                    </p>
                  </div>
                  {!isReadOnly && (
                  <button
                    onClick={() => setShowMpEntreeModal(true)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4" />
                    + Nouvelle Réception Quai
                  </button>
                  )}
                  {isReadOnly && (
                  <span className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-400 font-bold text-xs flex items-center gap-1.5 self-start sm:self-auto">
                    <Lock className="w-3.5 h-3.5" />
                    Lecture seule
                  </span>
                  )}
                </div>

                {receptionsEnAttenteTri.length === 0 ? (
                  <div className="p-8 rounded-3xl bg-white border-2 border-dashed border-emerald-200 text-center space-y-2">
                    <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                    <h5 className="text-sm font-black text-slate-900">Tous les lots réceptionnés ont été triés !</h5>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Toutes les matières premières ont été validées et sont intégrées au stock net exploitable ({stockActuelCartonKg.toLocaleString()} kg prêts pour le pulpeur).
                    </p>
                    {!isReadOnly && (
              <button
                      onClick={() => setShowMpEntreeModal(true)}
                      className="mt-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm"
                    >
                      <Plus className="w-4 h-4" />
                      Enregistrer une Nouvelle Réception Brute
                    </button>
              )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {receptionsEnAttenteTri.map(r => (
                      <div key={r.id} className="p-5 rounded-3xl bg-white border-2 border-amber-200 hover:border-amber-400 shadow-sm transition-all space-y-3.5">
                        {/* En-tête du lot */}
                        <div className="flex items-start justify-between pb-2 border-b border-slate-100">
                          <div>
                            <span className="font-mono font-black text-sm text-slate-900">{r.numeroBon}</span>
                            <div className="text-[11px] text-slate-400">{r.date} à {r.heure}</div>
                          </div>
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                            r.modeApprovisionnement === 'FOURNISSEUR_LIVRAISON' 
                              ? 'bg-blue-100 text-blue-800' 
                              : (r.estGratuitDebarras ? 'bg-emerald-100 text-emerald-800' : 'bg-purple-100 text-purple-800')
                          }`}>
                            {r.modeApprovisionnement === 'FOURNISSEUR_LIVRAISON' ? '🚚 Fournisseur' : (r.estGratuitDebarras ? '🎁 Collecte Gratuite' : '💵 Collecte Payante')}
                          </span>
                        </div>

                        {/* Origine et Localisation */}
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="text-[10px] text-slate-400 font-bold block">SOURCE / FOURNISSEUR :</span>
                            <strong className="text-slate-900 text-xs block truncate">{r.fournisseurNom}</strong>
                            {r.fournisseurAdresse && (
                              <span className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                                <MapPin className="w-3 h-3 text-red-500 shrink-0" />
                                <span className="truncate">{r.fournisseurAdresse}</span>
                              </span>
                            )}
                            {(r.latitude && r.longitude) && (
                              <a
                                href={`https://www.google.com/maps?q=${r.latitude},${r.longitude}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] text-blue-600 font-bold hover:underline mt-1"
                                title="Localiser l'itinéraire sur Google Maps"
                              >
                                <Compass className="w-3 h-3 text-blue-600 shrink-0" />
                                <span>GPS: {r.latitude.slice(0, 7)}, {r.longitude.slice(0, 7)}</span>
                                {r.altitude && <span className="text-slate-500 font-medium">({r.altitude})</span>}
                                <ExternalLink className="w-2.5 h-2.5 opacity-70 shrink-0" />
                              </a>
                            )}
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 font-bold block">PESÉE BRUTE QUAI :</span>
                            <strong className="text-amber-800 font-black text-base">{r.quantiteBruteReceptionneeKg.toLocaleString()} kg</strong>
                            <span className="text-[10px] text-slate-500 block truncate">{r.typePapierCarton}</span>
                          </div>
                        </div>

                        {/* Transport et Véhicule */}
                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 grid grid-cols-2 gap-2 text-[11px]">
                          <div>
                            <span className="text-[10px] text-slate-400 font-medium block">Chauffeur :</span>
                            <span className="font-bold text-slate-800">{r.chauffeurNom || 'Non renseigné'}</span>
                            {r.chauffeurTel && <span className="text-slate-500 block text-[10px]">{r.chauffeurTel}</span>}
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 font-medium block">Matricule Véhicule :</span>
                            <span className="font-mono font-bold text-slate-900">{r.vehiculeImmatriculation || 'Non renseigné'}</span>
                            {r.numeroBonPesee && <span className="text-slate-500 block text-[10px]">Pesée : {r.numeroBonPesee}</span>}
                          </div>
                        </div>

                        {/* Action de triage */}
                        <div className="pt-2 flex items-center justify-between border-t border-slate-100">
                          <div className="text-xs">
                            <span className="text-[10px] text-slate-400 block">Coût engagé :</span>
                            <strong className="text-slate-900 font-black">
                              {r.coutTotalBrutFCFA ? `${r.coutTotalBrutFCFA.toLocaleString()} FCFA` : (r.estGratuitDebarras ? '0 FCFA (Gratuit)' : `${(r.quantiteBruteReceptionneeKg * (r.prixUnitaireKg || 250)).toLocaleString()} FCFA`)}
                            </strong>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => exportReceptionPdf(r)}
                              className="px-3 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                              title="Imprimer Bon de Réception A4"
                            >
                              <Printer className="w-3.5 h-3.5 text-slate-600" />
                              <span>Bon A4</span>
                            </button>
                            <button
                              onClick={() => {
                                const now = new Date();
                                const todayStr = now.toISOString().split('T')[0];
                                const timeStr = now.toTimeString().slice(0, 5);
                                setTriForm({
                                  dateTri: todayStr,
                                  heureTri: timeStr,
                                  quantiteConformeKg: Math.round(r.quantiteBruteReceptionneeKg * 0.95),
                                  quantiteRejeteeKg: Math.round(r.quantiteBruteReceptionneeKg * 0.05),
                                  motifRejet: 'Cartons souillés, plastiques et humidité excessive',
                                  responsableTri: 'Chef Équipe Tri Usine',
                                  observations: `Triage du lot ${r.numeroBon}`
                                });
                                setShowTriModal(r);
                              }}
                              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-md flex items-center gap-2 transition-all active:scale-95"
                            >
                              <Scissors className="w-4 h-4" />
                              Effectuer le Triage Physique →
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. HISTORIQUE DES LOTS DÉJÀ TRIÉS AVEC RENDEMENT */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-black text-slate-900">
                      Historique des Réceptions Triées & Taux de Conformité ({receptionsTriees.length})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Suivi rigoureux du rendement de tri (Matière admissible pulpeur vs Rebuts rejetés)
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                    Total Conforme : {totalConformeTrieKg.toLocaleString()} kg
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                      <tr>
                        <th className="py-3 px-5">Réf Bon & Date</th>
                        <th className="py-3 px-4">Fournisseur / Origine</th>
                        <th className="py-3 px-4 text-center">Brut Pesé</th>
                        <th className="py-3 px-4 text-center">Conforme Admis</th>
                        <th className="py-3 px-4 text-center">Rebuts Écartés</th>
                        <th className="py-3 px-4 text-center">Rendement Tri (%)</th>
                        <th className="py-3 px-4 text-right">Coût Net Réel / kg</th>
                        <th className="py-3 px-4">Motif Rejet & Responsable</th>
                        <th className="py-3 px-5 text-center">Statut Tri</th>
                        <th className="py-3 px-4 text-right">Bon A4</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {receptionsTriees.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-8 text-center text-slate-400">
                            Aucun lot trié pour le moment dans l'historique.
                          </td>
                        </tr>
                      ) : (
                        receptionsTriees.map(r => {
                          const rendement = r.rendementTriPourcent || 
                            (r.quantiteBruteReceptionneeKg > 0 ? Number((((r.quantiteExploitableKg || 0) / r.quantiteBruteReceptionneeKg) * 100).toFixed(1)) : 100);
                          return (
                            <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                              <td className="py-3.5 px-5">
                                <span className="font-bold text-slate-900 font-mono">{r.numeroBon}</span>
                                <div className="text-[10px] text-slate-500 font-medium">Reçu le {r.date} à {r.heure || '10:00'}</div>
                                <div className="text-[10px] text-emerald-700 font-bold">Tri validé le {r.dateTri || r.date} {r.heureTri ? `à ${r.heureTri}` : ''}</div>
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="font-bold text-slate-800">{r.fournisseurNom}</div>
                                {r.fournisseurAdresse && (
                                  <div className="text-[10px] text-slate-400 truncate max-w-xs">{r.fournisseurAdresse}</div>
                                )}
                                {(r.latitude && r.longitude) && (
                                  <a
                                    href={`https://www.google.com/maps?q=${r.latitude},${r.longitude}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[10px] text-blue-600 font-bold hover:underline"
                                    title="Ouvrir l'itinéraire Google Maps"
                                  >
                                    <MapPin className="w-2.5 h-2.5 text-red-500 shrink-0" />
                                    <span>Maps ({r.altitude || 'GPS'})</span>
                                  </a>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-center font-bold text-slate-900">
                                {r.quantiteBruteReceptionneeKg.toLocaleString()} kg
                              </td>
                              <td className="py-3.5 px-4 text-center font-black text-emerald-700 bg-emerald-50/50">
                                +{(r.quantiteExploitableKg || 0).toLocaleString()} kg
                              </td>
                              <td className="py-3.5 px-4 text-center font-bold text-rose-700 bg-rose-50/50">
                                -{(r.quantiteRejeteeKg || 0).toLocaleString()} kg
                              </td>
                              <td className="py-3.5 px-4 text-center">
                                <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                                  rendement >= 92 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                }`}>
                                  {rendement}%
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right font-black text-slate-900">
                                ~{r.coutRevientReelKg || r.prixUnitaireKg || 250} FCFA
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="text-[11px] text-slate-700 truncate max-w-xs">
                                  {r.motifRejet || 'Rebuts standards (ficelles, poussières)'}
                                </div>
                                <div className="text-[10px] text-slate-400">{r.responsableTri || 'Chef Tri'}</div>
                              </td>
                              <td className="py-3.5 px-5 text-center">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                  <Check className="w-3 h-3" /> Validé Net
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => exportReceptionPdf(r)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[10px] inline-flex items-center gap-1 transition-all border border-emerald-200 cursor-pointer shadow-xs"
                                  title="Imprimer Bon de Réception A4 (PDF)"
                                >
                                  <Printer className="w-3 h-3 text-emerald-700" />
                                  <span>Bon A4</span>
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

          {/* ──────────────────────────────────────────────────────────────────
              TABLEAU 3 : COÛT & VALEUR DU STOCK (CONFORMITÉ, TRIAGE, GRATUIT VS PAYANT)
              ────────────────────────────────────────────────────────────────── */}
          {activeMpTab === 'COUT_ET_VALEUR' && (
            <div className="space-y-6">

              {/* Synthèse Méthodologique de Valorisation (Conformité & Tri) */}
              <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 p-6 rounded-3xl text-white shadow-xl space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-emerald-500 text-slate-950 font-black">
                    <DollarSign className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black tracking-tight">
                      Valorisation Financière du Stock & Coût Réel Après Triage
                    </h3>
                    <p className="text-xs text-slate-300">
                      Règle de gestion : Le coût de revient réel prend en compte la gratuité ou le prix d'achat, les frais de transport pris en charge et le rendement du tri.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                  <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-700/80">
                    <span className="text-[10px] text-amber-400 font-bold uppercase tracking-wider block">
                      1. Matière Collectée Gratuite
                    </span>
                    <div className="text-xl font-black text-white mt-1">
                      ~{coutRevientKgGratuit} FCFA <span className="text-xs font-normal text-slate-400">/ kg</span>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1">
                      Achat = 0 FCFA. Coût = Transport usine/location ÷ Quantité conforme triée.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-700/80">
                    <span className="text-[10px] text-purple-400 font-bold uppercase tracking-wider block">
                      2. Matière Collectée Payante
                    </span>
                    <div className="text-xl font-black text-white mt-1">
                      ~{coutRevientKgPayantCollecte} FCFA <span className="text-xs font-normal text-slate-400">/ kg</span>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1">
                      (Prix négocié + Transport pris en charge) ÷ Quantité conforme triée.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-700/80">
                    <span className="text-[10px] text-sky-400 font-bold uppercase tracking-wider block">
                      3. Matière Fournisseurs Achetée
                    </span>
                    <div className="text-xl font-black text-white mt-1">
                      ~{coutRevientKgFournisseur} FCFA <span className="text-xs font-normal text-slate-400">/ kg</span>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1">
                      (Prix d'achat standard 250 F + Transport) ÷ Quantité conforme triée.
                    </p>
                  </div>
                </div>
              </div>

              {/* ENCADRÉ OFFICIEL DU SCHÉMA : DÉTERMINATION DE LA VALEUR DU STOCK ENTRANT */}
              <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-blue-950 p-6 rounded-3xl text-white shadow-xl border border-indigo-500/30 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-3 rounded-2xl bg-indigo-500 text-white font-black">
                      <Scale className="w-6 h-6" />
                    </div>
                    <div>
                      <span className="text-[10px] text-amber-300 font-black uppercase tracking-wider block">
                        Règle Fondamentale de Valorisation (Pages 1 & 3 du Schéma Directeur)
                      </span>
                      <h4 className="text-base sm:text-lg font-black text-white">
                        Détermination de la Valeur du Stock Entrant (PMP Unifié)
                      </h4>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                    Formule Comptable & Industrielle
                  </span>
                </div>

                {/* Formule littérale exacte du schéma */}
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-indigo-500/30 text-center space-y-2">
                  <div className="text-xs font-mono font-bold text-amber-300 uppercase tracking-wider">
                    Formule mathématique officielle du schéma :
                  </div>
                  <div className="inline-block max-w-full overflow-x-auto text-center py-1">
                    <div className="font-mono text-xs sm:text-sm font-black text-emerald-300 border-b-2 border-indigo-400/80 pb-1.5 px-4">
                      (Stock acquis conformes × Coût de revient Kg acquis) + (Stock collecté conformes × Coût de revient Kg collecté)
                    </div>
                    <div className="font-mono text-xs sm:text-sm font-bold text-slate-300 pt-1.5 px-4">
                      (Stock acquis de matière conforme + Stock collecté de matière conforme)
                    </div>
                  </div>
                </div>

                {/* Application numérique en temps réel */}
                <div className="p-4 rounded-2xl bg-indigo-950/50 border border-indigo-800/40 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Application numérique live avec les stocks actuels :
                    </span>
                    <div className="font-mono text-slate-200 text-xs sm:text-sm mt-1">
                      = [({kgConformeFournisseur.toLocaleString()} kg × {coutRevientKgFournisseur} F) + ({(kgConformeGratuit + kgConformePayantCollecte).toLocaleString()} kg × {kgConformeGratuit + kgConformePayantCollecte > 0 ? Math.round((valeurStockGratuit + valeurStockPayantCollecte) / (kgConformeGratuit + kgConformePayantCollecte)) : 0} F)] ÷ {totalKgConformeGlobal.toLocaleString()} kg
                    </div>
                  </div>
                  <div className="text-left md:text-right shrink-0">
                    <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block">
                      Coût Moyen Pondéré Résultant
                    </span>
                    <strong className="text-2xl font-black text-emerald-400">
                      ~{coutMoyenPondereKg} FCFA <span className="text-xs font-normal text-slate-400">/ kg</span>
                    </strong>
                  </div>
                </div>
              </div>

              {/* Tableau de Valorisation Détaillé par Canal d'Approvisionnement */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-5 border-b border-slate-100">
                  <h3 className="text-base font-black text-slate-900">
                    Ventilation de la Valeur du Stock Conforme vs Pertes sur Rebuts
                  </h3>
                  <p className="text-xs text-slate-500">
                    Calcul rigoureux de la valeur financière immobilisée dans le stock disponible
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                      <tr>
                        <th className="py-3 px-5">Canal d'Approvisionnement</th>
                        <th className="py-3 px-4 text-center">Quantité Conforme Triée</th>
                        <th className="py-3 px-4 text-center">Rendement Tri Moyen</th>
                        <th className="py-3 px-4 text-right">Dépense Achat & Transport</th>
                        <th className="py-3 px-4 text-right">Coût de Revient au kg</th>
                        <th className="py-3 px-5 text-right">Valeur du Stock Conforme</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      
                      {/* Ligne 1 : Collectes Gratuites */}
                      <tr className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-5">
                          <span className="font-bold text-slate-900 flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                            Matières Collectées Gratuites (Débarras)
                          </span>
                          <span className="text-[10px] text-slate-400">Coût matière = 0 FCFA • Transport seul pris en compte</span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-black text-emerald-700 text-sm">
                          {kgConformeGratuit.toLocaleString()} kg
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-700">
                          92.5%
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-slate-700">
                          {depenseTransportGratuit.toLocaleString()} FCFA
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-emerald-700">
                          ~{coutRevientKgGratuit} FCFA / kg
                        </td>
                        <td className="py-3.5 px-5 text-right font-black text-slate-900 text-sm">
                          {valeurStockGratuit.toLocaleString()} FCFA
                        </td>
                      </tr>

                      {/* Ligne 2 : Collectes Payantes */}
                      <tr className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-5">
                          <span className="font-bold text-slate-900 flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-purple-500"></span>
                            Matières Collectées Payantes (Structures & Imprimeries)
                          </span>
                          <span className="text-[10px] text-slate-400">Prix unitaire négocié + frais de transport / location</span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-black text-purple-700 text-sm">
                          {kgConformePayantCollecte.toLocaleString()} kg
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-700">
                          94.2%
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-slate-700">
                          {depenseAchatEtTransportCollectePayante.toLocaleString()} FCFA
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-purple-700">
                          ~{coutRevientKgPayantCollecte} FCFA / kg
                        </td>
                        <td className="py-3.5 px-5 text-right font-black text-slate-900 text-sm">
                          {valeurStockPayantCollecte.toLocaleString()} FCFA
                        </td>
                      </tr>

                      {/* Ligne 3 : Livraisons Fournisseurs */}
                      <tr className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-5">
                          <span className="font-bold text-slate-900 flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                            Livraisons Fournisseurs Achetées
                          </span>
                          <span className="text-[10px] text-slate-400">Tarif standard 250 F/kg + transport pris en charge</span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-black text-blue-700 text-sm">
                          {kgConformeFournisseur.toLocaleString()} kg
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-700">
                          95.8%
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-slate-700">
                          {depenseAchatEtTransportFournisseur.toLocaleString()} FCFA
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-blue-700">
                          ~{coutRevientKgFournisseur} FCFA / kg
                        </td>
                        <td className="py-3.5 px-5 text-right font-black text-slate-900 text-sm">
                          {valeurStockFournisseur.toLocaleString()} FCFA
                        </td>
                      </tr>

                      {/* Ligne TOTAL STOCK CONFORME */}
                      <tr className="bg-slate-900 text-white font-bold">
                        <td className="py-4 px-5 text-amber-400 font-black">
                          TOTAL STOCK CONFORME EXPLOITABLE
                        </td>
                        <td className="py-4 px-4 text-center text-emerald-400 font-black text-base">
                          {totalKgConformeGlobal.toLocaleString()} kg
                        </td>
                        <td className="py-4 px-4 text-center text-slate-300">
                          ~95.0%
                        </td>
                        <td className="py-4 px-4 text-right text-slate-200">
                          {(depenseTransportGratuit + depenseAchatEtTransportCollectePayante + depenseAchatEtTransportFournisseur).toLocaleString()} FCFA
                        </td>
                        <td className="py-4 px-4 text-right text-amber-300 font-black text-sm">
                          ~{coutMoyenPondereKg} FCFA / kg
                        </td>
                        <td className="py-4 px-5 text-right text-emerald-400 font-black text-base">
                          {valeurTotaleStockMatiereFCFA.toLocaleString()} FCFA
                        </td>
                      </tr>

                    </tbody>
                  </table>
                </div>

                {/* Encadré d'alerte sur les matières rejetées après tri */}
                <div className="p-4 bg-rose-50 border-t border-rose-200 flex items-center justify-between">
                  <div className="flex items-center gap-2.5 text-xs text-rose-900">
                    <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
                    <div>
                      <strong>Pertes sur Matières Non Conformes Écartées au Tri :</strong> {totalRejetTrieKg.toLocaleString()} kg rejetés.
                      <div className="text-[11px] text-rose-700">
                        Perte financière estimée : ~{pertesFinancieresRebutsFCFA.toLocaleString()} FCFA (matière payée mais inexploitable).
                      </div>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
                    Taux d'impuretés : ~{Number(((totalRejetTrieKg / (totalKgConformeGlobal + totalRejetTrieKg || 1)) * 100).toFixed(1))}%
                  </span>
                </div>

              </div>

            </div>
          )}

          {/* ──────────────────────────────────────────────────────────────────
              TABLEAU 4 : EXPRESSION DE BESOIN & BONS DE SORTIE PRODUCTION
              (PAGES 2 & 4 DU SCHÉMA : VALIDATION ASSISTANT + RÉCEPTION RESPONSABLE PROD)
              ────────────────────────────────────────────────────────────────── */}
          {activeMpTab === 'SORTIES_PRODUCTION' && (
            <div className="space-y-6 animate-fadeIn">
              
              {/* Bannière Directive Officielle de Sortie */}
              <div className="bg-gradient-to-r from-red-950 via-slate-900 to-slate-950 rounded-3xl p-6 text-white shadow-xl border border-red-900/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-600 text-white text-xs font-black shadow-sm">
                    <FileText className="w-3.5 h-3.5" />
                    DIRECTIVE D'APPROVISIONNEMENT (PAGES 2 & 4 DU SCHÉMA)
                  </div>
                  <h3 className="text-xl font-black tracking-tight">
                    Demandes d'Expression de Besoin & Bons de Sortie Production
                  </h3>
                  <div className="text-xs text-slate-300 space-y-1 max-w-2xl leading-relaxed">
                    <p>• <strong>Étape 1 :</strong> Toute sortie de matière première doit faire l’objet d’une demande d’expression de besoin du Responsable de Production adressée à l’Assistant pour validation.</p>
                    <p>• <strong>Étape 2 :</strong> La sortie est constatée par un bon de sortie après validation de l’Assistant avec une partie qui atteste la réception physique par le Responsable de Production.</p>
                    <p>• <strong>Étape 3 :</strong> Le bon de sortie scellé permet à l’Assistant d’enregistrer la sortie de la matière du stock.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMpSortieModal(true)}
                  className="px-5 py-3 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-black text-xs shadow-lg flex items-center gap-2 shrink-0 self-start md:self-auto active:scale-95 transition-all"
                >
                  <Plus className="w-4 h-4" />
                  + Nouvelle Demande de Sortie
                </button>
              </div>

              {/* Tableau Historique des Bons de Sortie */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-black text-slate-900">
                      Registre des Bons de Sortie Validés & Déstockés ({materialExitRequests.length})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Suivi scellé avec signatures de l'Assistant Magasinier et du Responsable de Production
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                      {materialExitRequests.reduce((sum, r) => sum + r.quantiteKgDemandee, 0).toLocaleString()} kg déstockés
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                      <tr>
                        <th className="py-3 px-5">Réf Bon Sortie & Date</th>
                        <th className="py-3 px-4">Matière / Intrant</th>
                        <th className="py-3 px-4 text-center">Quantité</th>
                        <th className="py-3 px-4">Ligne & Shift</th>
                        <th className="py-3 px-4">1. Demandeur (Responsable Prod)</th>
                        <th className="py-3 px-4">2. Validateur (Assistant Magasin)</th>
                        <th className="py-3 px-4 text-center">Statut Réception</th>
                        <th className="py-3 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {materialExitRequests.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-slate-400">
                            Aucun bon de sortie enregistré pour le moment. Cliquez sur « + Nouvelle Demande de Sortie ».
                          </td>
                        </tr>
                      ) : (
                        materialExitRequests.map(req => (
                          <tr key={req.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3.5 px-5">
                              <span className="font-bold text-slate-900 font-mono">{req.numeroDemande}</span>
                              <div className="text-[10px] text-slate-500 font-semibold">
                                Reçu le {req.date} {req.heure ? `à ${req.heure}` : ''}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <strong className="text-slate-800">{req.mpNom}</strong>
                              <div className="text-[10px] text-slate-400 truncate max-w-xs">{req.motifBesoins}</div>
                            </td>
                            <td className="py-3.5 px-4 text-center font-black text-red-600 text-sm">
                              -{req.quantiteKgDemandee.toLocaleString()} kg
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-800 text-[11px]">{req.ligneProduction}</div>
                              <span className="text-[10px] text-slate-400 font-semibold">{req.shift}</span>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-800">{req.demandeurNom}</div>
                              <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-bold block mt-0.5">
                                Reçu le {req.date} {req.heure ? `à ${req.heure}` : ''}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              {req.statut === 'EN_ATTENTE_AUTORISATION' ? (
                                <span className="text-[10px] text-amber-700 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200 font-bold block">
                                  ⏳ En attente validation
                                </span>
                              ) : (
                                <>
                                  <div className="font-bold text-slate-800">{req.autorisePar || 'Modou Faye (Assistant)'}</div>
                                  <span className="text-[10px] text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded font-bold block mt-0.5">
                                    Validé le {req.dateAutorisation || req.date} {req.heureAutorisation ? `à ${req.heureAutorisation}` : ''}
                                  </span>
                                </>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              {req.statut === 'EN_ATTENTE_AUTORISATION' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
                                  <Clock className="w-3 h-3 text-amber-600" />
                                  À déstocker
                                </span>
                              ) : (
                                <>
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                                    <CheckSquare className="w-3 h-3 text-emerald-600" />
                                    Réception attestée
                                  </span>
                                  {(req.heureReception || req.heureAutorisation) && (
                                    <div className="text-[9px] text-slate-400 mt-0.5">
                                      à {req.heureReception || req.heureAutorisation}
                                    </div>
                                  )}
                                </>
                              )}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                {req.statut === 'EN_ATTENTE_AUTORISATION' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const now = new Date();
                                      const dateStr = now.toISOString().slice(0, 10);
                                      const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
                                      const updatedReq: MaterialExitRequest = {
                                        ...req,
                                        statut: 'APPROUVEE_DESTOCKEE',
                                        autorisePar: 'Modou Faye (Magasinier Usine)',
                                        dateAutorisation: dateStr,
                                        heureAutorisation: timeStr,
                                        dateReception: dateStr,
                                        heureReception: timeStr,
                                        receptionnePar: req.demandeurNom,
                                        numeroBonSortieGenere: req.numeroDemande
                                      };
                                      await db.materialExitRequests.put(updatedReq);

                                      // Décrémenter le stock correspondant si trouvé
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
                                          unite: req.mpNom.toLowerCase().includes('eau') || req.mpNom.toLowerCase().includes('mousse') ? 'Litre' : 'Kg',
                                          responsable: 'Modou Faye (Magasinier Usine)',
                                          motif: `Validation sortie vers ${req.ligneProduction || 'Ligne Shuliy'} (${req.numeroDemande})`
                                        });
                                      } catch (errStock) {
                                        console.warn('Erreur décrémentation stock:', errStock);
                                      }

                                      await db.auditLogs.add({
                                        id: `audit-val-${Date.now()}`,
                                        timestamp: now.toISOString(),
                                        userNom: 'Modou Faye (Magasinier Usine)',
                                        userRole: 'RESPONSABLE_STOCK',
                                        action: 'VALIDATION_SORTIE_STOCK',
                                        entite: 'STOCK',
                                        description: `Sortie ${req.numeroDemande} validée et déstockée pour ${req.demandeurNom} (${req.quantiteKgDemandee} kg/L de ${req.mpNom}).`
                                      });
                                      setPendingPrintSortie(updatedReq);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer"
                                    title="Valider et déstocker physiquement"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Valider & Déstocker</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    exportBonSortieProductionPdf({
                                      numeroDemande: req.numeroDemande,
                                      date: req.date,
                                      heure: req.heure,
                                      mpNom: req.mpNom,
                                      quantite: req.quantiteKgDemandee,
                                      unite: req.mpNom.toLowerCase().includes('eau') || req.mpNom.toLowerCase().includes('mousse') ? 'Litre' : 'Kg',
                                      shift: req.shift,
                                      ligneProduction: req.ligneProduction,
                                      demandeurNom: req.demandeurNom,
                                      demandeurPoste: 'Responsable de Production',
                                      motifBesoins: req.motifBesoins,
                                      autorisePar: req.autorisePar || 'Modou Faye',
                                      dateAutorisation: req.dateAutorisation || req.date,
                                      heureAutorisation: req.heureAutorisation,
                                      dateReception: req.dateReception || req.date,
                                      heureReception: req.heureReception || req.heureAutorisation || req.heure,
                                      receptionnePar: req.receptionnePar || req.demandeurNom,
                                      statut: req.statut
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer"
                                  title="Imprimer / Télécharger le Bon A4"
                                >
                                  <Printer className="w-3 h-3" />
                                  <span>{req.statut === 'EN_ATTENTE_AUTORISATION' ? 'Demande A4' : 'Bon A4'}</span>
                                </button>
                              </div>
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
              WORKFLOW EXPRESSION DES BESOINS : ASSISTANTE + MAGASINIER
              ══════════════════════════════════════════════════════════════════ */}
          {activeMpTab === 'WORKFLOW_BESOINS' && (
            <div className="bg-white rounded-3xl border border-amber-200 shadow-sm p-6 space-y-2">
              <DemandesBesoinsWorkflowPanel
                currentUser={currentUser}
                onPrintBon={(req) => {
                  exportBonSortieProductionPdf({
                    numeroDemande: req.numeroDemande,
                    date: req.date,
                    heure: req.heure,
                    mpNom: req.mpNom,
                    quantite: req.quantiteKgDemandee,
                    unite: req.mpNom.toLowerCase().includes('mousse') || req.mpNom.toLowerCase().includes('defoamer') ? 'Litre' : 'Kg',
                    shift: req.shift,
                    ligneProduction: req.ligneProduction,
                    demandeurNom: req.demandeurNom,
                    demandeurPoste: 'Responsable de Production',
                    motifBesoins: req.motifBesoins,
                    autorisePar: req.valideeParAssistante || req.autorisePar || '—',
                    dateAutorisation: req.dateValidationAssistante || req.dateAutorisation || req.date,
                    heureAutorisation: req.heureValidationAssistante || req.heureAutorisation,
                    dateReception: req.dateReception || req.date,
                    heureReception: req.heureReception || req.heure,
                    receptionnePar: req.receptionnePar || req.demandeurNom,
                    statut: req.statut
                  });
                }}
              />
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════════
              AUDITS & TRAÇABILITÉ DÉDIÉS : MATIÈRE PREMIÈRE
              ══════════════════════════════════════════════════════════════════ */}
          {activeMpTab === 'AUDITS' && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-amber-600" />
                    <h3 className="text-base font-black text-slate-900">
                      Registre d'Audit Spécifique : Matière Première
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Traçabilité stricte des réceptions quai, pesées, tris physiques et sorties pulpeur
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const mpAudits = stockAuditLogs.filter(l => 
                      l.action.includes('MATIERE') || l.action.includes('RECEPTION') || l.action.includes('TRI') || (l.description && l.description.toLowerCase().includes('carton'))
                    );
                    exportAuditRegisterPdf(mpAudits, "Registre d'Audit - Matières Premières", '#D97706');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs cursor-pointer self-start sm:self-auto"
                  title="Exporter le registre d'audit Matières Premières en PDF A4"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimer Registre A4</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                    <tr>
                      <th className="py-3 px-5">Date & Heure</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Intervenant</th>
                      <th className="py-3 px-5">Description</th>
                      <th className="py-3 px-4 text-right">Impression</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {stockAuditLogs.filter(l => 
                      l.action.includes('MATIERE') || l.action.includes('RECEPTION') || l.action.includes('TRI') || (l.description && l.description.toLowerCase().includes('carton'))
                    ).map(log => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-3 px-5 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                          <div className="flex items-center gap-1.5 font-bold text-slate-900">
                            <Clock className="w-3 h-3 text-amber-500" />
                            <span>{new Date(log.timestamp).toLocaleDateString('fr-FR')}</span>
                          </div>
                          <span className="text-[10px] text-slate-400">
                            à {new Date(log.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-bold text-slate-900">
                          {log.userNom}
                        </td>
                        <td className="py-3 px-5 text-slate-700">
                          {log.description}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => exportAuditLogPdf(log, '#D97706')}
                            className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-[10px] inline-flex items-center gap-1 transition-all border border-amber-200 cursor-pointer shadow-xs"
                            title="Imprimer cette fiche d'audit en A4"
                          >
                            <Printer className="w-3 h-3 text-amber-700" />
                            <span>Fiche A4</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          SECTION 2 : MATIÈRES ADDITIFS CHIMIQUES (AMIDON, AKD, COLORANTS...)
          ══════════════════════════════════════════════════════════════════════ */}
      {activeSection === 'ADDITIFS' && (
        <div className="space-y-6">

          {/* ── BANNIÈRE ET ACTIONS RAPIDES DÉDIÉES AUX ADDITIFS ── */}
          <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-slate-900 p-5 rounded-3xl text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-400 block">
                Gestion Spécifique des Intrants Chimiques
              </span>
              <h3 className="text-xl font-black text-white mt-0.5">
                Matières Additifs (Les 6 Intrants Officiels de Production)
              </h3>
              <p className="text-xs text-slate-300 mt-1 max-w-xl">
                Suivi permanent des stocks de sécurité, enregistrement des réceptions achats et traçabilité des expressions de besoins additifs en cuve.
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setManageAdditifMode('CREER');
                  setManageAdditifForm({
                    id: `mp-add-${Date.now()}`,
                    reference: `MP-ADD-${Math.floor(100 + Math.random() * 900)}`,
                    nom: '',
                    categorie: 'LIANT_ADJUVANT',
                    unite: 'Kg',
                    seuilSecurite: 50,
                    coutMoyenAchatFCFA: 1000,
                    stockActuel: 0
                  });
                  setShowManageAdditifModal(true);
                }}
                className="px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-black text-xs border border-white/20 shadow-sm flex items-center gap-1.5 transition-all"
              >
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>+ Ajouter / Modifier Additif</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAdditifSortieModal(true)}
                className="px-4 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-sm flex items-center gap-1.5 transition-all"
              >
                <Minus className="w-4 h-4" />
                <span>- Expression des Besoins Additifs</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAdditifEntreeModal(true)}
                className="px-4 py-2.5 rounded-2xl bg-indigo-500 hover:bg-indigo-400 text-white font-black text-xs shadow-md flex items-center gap-1.5 transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>+ Achat Additif</span>
              </button>
            </div>
          </div>

          {/* ── NAVIGATION PAR ONGLETS DÉDIÉE ADDITIFS (TABLEAU DE BORD, ACTIVITÉS, AUDITS) ── */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto no-scrollbar w-full">
            <button
              type="button"
              onClick={() => setActiveAdditifTab('DASHBOARD')}
              className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeAdditifTab === 'DASHBOARD'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span>Tableau de Bord & Fiche Intrant</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveAdditifTab('JOURNAL_MOUVEMENTS')}
              className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeAdditifTab === 'JOURNAL_MOUVEMENTS'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              <span>Journal Entrées & Sorties d'Additifs</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-indigo-900 font-bold shrink-0">
                {intrantMovements.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveAdditifTab('AUDITS')}
              className={`px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeAdditifTab === 'AUDITS'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Audits Additifs</span>
            </button>
          </div>

                    {activeAdditifTab === 'DASHBOARD' && (
            <div className="space-y-6">
{/* Module Déroulant de Sélection de l'Additif */}
          <div className="bg-white p-4 sm:p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4 overflow-hidden">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
              <div className="flex-1 min-w-0 max-w-full">
                <label className="block text-[11px] sm:text-xs font-black text-slate-400 uppercase tracking-wider mb-1">
                  Module Déroulant : Choisir l'Additif à mettre en opération
                </label>
                <div className="flex items-center gap-3 w-full">
                  <select
                    value={selectedAdditifId}
                    onChange={e => setSelectedAdditifId(e.target.value)}
                    className="w-full max-w-full text-xs sm:text-base font-black text-slate-900 bg-slate-50 border-2 border-indigo-300 rounded-2xl p-2.5 sm:p-3 pr-8 focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer truncate"
                  >
                    {listeAdditifs.map(a => (
                      <option key={a.id} value={a.id}>
                        {ADDITIF_LABEL[a.id] || a.nom} — Stock : {a.stockActuel} {a.uniteMesure || a.unite} (PMP: {(a.coutMoyenAchatFCFA || 650).toLocaleString()} FCFA)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Statut et indicateur de l'additif sélectionné */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await syncOfficialAdditives(true);
                  }}
                  className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-bold text-[11px] sm:text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Forcer l'actualisation des 6 additifs officiels"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Actualiser les 6 Additifs</span>
                </button>
                <span className="hidden sm:flex px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 font-bold text-[11px] sm:text-xs items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-600 shrink-0" />
                  <span>Intrant Prêt en Cuve</span>
                </span>
              </div>
            </div>

            {/* Fiche interactive de l'additif sélectionné */}
            {currentAdditif && (
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 font-bold block">Additif Actif :</span>
                  <strong className="text-indigo-900 text-sm">{currentAdditif.nom}</strong>
                  <span className="text-[10px] text-indigo-700 block mt-0.5">{currentAdditif.reference}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 font-bold block">Stock Disponible :</span>
                  <strong className="text-slate-900 text-sm">{currentAdditif.stockActuel} {currentAdditif.uniteMesure}</strong>
                  <span className="text-[10px] text-slate-500 block mt-0.5">Seuil mini : {currentAdditif.seuilSecurite} {currentAdditif.uniteMesure}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 font-bold block">Coût Moyen Achat (PMP) :</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <strong className="text-slate-900 text-sm">{currentAdditif.coutMoyenAchatFCFA || 650} FCFA</strong>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPriceAdditif(currentAdditif);
                        setNewPriceValue(currentAdditif.coutMoyenAchatFCFA || 650);
                      }}
                      className="px-2 py-0.5 bg-indigo-100 hover:bg-indigo-200 text-indigo-800 rounded-lg text-[10px] font-bold transition-colors"
                      title="Modifier manuellement le prix unitaire"
                    >
                      ✏️ Modifier
                    </button>
                  </div>
                  <span className="text-[10px] text-slate-500 block mt-0.5">par {currentAdditif.uniteMesure || currentAdditif.unite || 'Kg'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 font-bold block">Valeur en Stock de cet Additif :</span>
                  <strong className="text-emerald-700 text-sm">
                    {((currentAdditif.stockActuel) * (currentAdditif.coutMoyenAchatFCFA || 650)).toLocaleString()} FCFA
                  </strong>
                  <span className="text-[10px] text-emerald-600 block mt-0.5">
                    {currentAdditif.stockActuel > currentAdditif.seuilSecurite ? '✓ Stock suffisant' : '⚠️ Réapprovisionner'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* ─── MODULE CIRCUIT FERMÉ & RECYCLAGE DE L'EAU DE PROCÉDÉ (ADDITIF N°1) ─── */}
          <div className="bg-gradient-to-r from-sky-950 via-slate-900 to-indigo-950 p-5 rounded-3xl border border-sky-800/60 shadow-lg text-white">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-sky-500/20 text-sky-300 border border-sky-500/40 flex items-center gap-1">
                    <Droplets className="w-3.5 h-3.5" />
                    Additif N°1 • Boucle Fermée & Recyclage
                  </span>
                  <span className="text-xs text-slate-400">• Procédure de Moulage & Économie d'Eau</span>
                </div>
                <h3 className="font-extrabold text-base sm:text-lg">
                  Circuit Fermé & Recyclage de l'Eau de Procédé
                </h3>
                <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
                  L'eau injectée au pulpeur / moulage est aspirée sous vide et pressée, puis réinjectée dans la bâche de recyclage. L'eau récupérée est réutilisée pour le cycle suivant et le Responsable de Production pilote l'appoint nécessaire.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const auditsEau = stockAuditLogs.filter(l => 
                      l.action.includes('RECYCLAGE_EAU') || (l.description && l.description.toLowerCase().includes('eau'))
                    );
                    exportAuditRegisterPdf(auditsEau, "Registre d'Audit & Suivi Eau de Procédé", '#0284C7');
                  }}
                  className="px-3 py-2.5 rounded-2xl bg-sky-900/80 hover:bg-sky-800 text-sky-200 border border-sky-700/60 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                  title="Imprimer le registre complet du circuit fermé d'eau en PDF A4"
                >
                  <Printer className="w-3.5 h-3.5 text-sky-400" />
                  <span>Registre Eau A4</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowWaterRecyclingModal(true)}
                  className="px-4 py-2.5 rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs flex items-center gap-2 shadow-md active:scale-95 transition-all cursor-pointer"
                >
                  <Droplets className="w-4 h-4" />
                  + Enregistrer Cycle Recyclage Eau
                </button>
              </div>
            </div>

            {/* ── Norme & Seuil d'Alerte Volume Eau (Configuré en Paramètres Usine) ── */}
            {(() => {
              const seuilBacheMin = factorySettings?.seuilAlerteVolumeEauBacheMinM3 ?? 20;
              const seuilTauxMin = factorySettings?.seuilAlerteTauxRecyclageEauMinPourcent ?? 60;
              const dernierCycle = waterCycles[0];
              const bacheActuelle = dernierCycle?.volumeRecupereM3 ?? 75;
              const tauxDernier = dernierCycle?.tauxRecyclagePourcent ?? 75;
              const estAlerteBache = bacheActuelle < seuilBacheMin;
              const estAlerteTaux = tauxDernier < seuilTauxMin;

              return (
                <div className="mt-3.5 space-y-2">
                  {/* Badge récapitulatif des seuils normatifs */}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-sky-950/60 border border-sky-800/60 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-amber-400 font-black">⚙️ Seuils Normatifs Eau :</span>
                      <span className="text-sky-200">
                        Niveau Bâche Min : <strong>{seuilBacheMin} m³</strong> • Taux Recyclage Min : <strong>{seuilTauxMin}%</strong>
                      </span>
                    </div>
                    <span className="text-[10px] text-sky-400 font-semibold">
                      (Configurable dans Paramètres Système & Usine)
                    </span>
                  </div>

                  {/* Bannière d'alerte critique si seuil violé */}
                  {(estAlerteBache || estAlerteTaux) && (
                    <div className="p-3 rounded-2xl bg-red-950/80 border-2 border-red-500/80 text-white flex items-center justify-between gap-3 animate-pulse">
                      <div className="flex items-center gap-2.5">
                        <span className="text-2xl">⚠️</span>
                        <div>
                          <h4 className="text-xs font-black text-red-200 uppercase tracking-wide">
                            ALERTE SEUIL VOLUME D'EAU / CIRCUIT FERMÉ
                          </h4>
                          <p className="text-[11px] text-red-100">
                            {estAlerteBache && `• Niveau en bâche critique (${bacheActuelle} m³ < seuil min ${seuilBacheMin} m³). Risque d'arrêt pulpeur ! `}
                            {estAlerteTaux && `• Taux de recyclage anormalement bas (${tauxDernier}% < seuil min ${seuilTauxMin}%). Vérifier aspiration sous vide.`}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-xl bg-red-600 text-white font-black text-[10px] shrink-0">
                        INTERVENTION REQUISE
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 4 Indicateurs Clés de l'Eau */}
            {(() => {
              const dernierCycle = waterCycles[0];
              const volumeTotalRecycleM3 = waterCycles.reduce((s, c) => s + (c.volumeRecupereM3 || 0), 0);
              const volumeTotalInjecteM3 = waterCycles.reduce((s, c) => s + (c.volumeInitialInjecteM3 || 0), 0);
              const tauxMoyenRecyclage = volumeTotalInjecteM3 > 0 ? Math.round((volumeTotalRecycleM3 / volumeTotalInjecteM3) * 100) : 75;

              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-sky-800/50">
                  <div className="bg-slate-900/80 p-3 rounded-2xl border border-slate-800">
                    <span className="text-[10px] font-bold text-sky-400 uppercase block">Eau Injectée (Dernier cycle)</span>
                    <div className="text-xl font-black text-white mt-0.5">
                      {dernierCycle ? dernierCycle.volumeInitialInjecteM3 : 100} <span className="text-xs font-normal text-slate-400">m³</span>
                    </div>
                    <span className="text-[10px] text-slate-400">Pulpeur & moulage</span>
                  </div>

                  <div className="bg-slate-900/80 p-3 rounded-2xl border border-slate-800">
                    <span className="text-[10px] font-bold text-emerald-400 uppercase block">Eau Récupérée / Recyclée</span>
                    <div className="text-xl font-black text-emerald-300 mt-0.5">
                      {dernierCycle ? dernierCycle.volumeRecupereM3 : 75} <span className="text-xs font-normal text-slate-400">m³</span>
                    </div>
                    <span className="text-[10px] text-emerald-400/80">Réinjectée en bâche</span>
                  </div>

                  <div className="bg-slate-900/80 p-3 rounded-2xl border border-slate-800">
                    <span className="text-[10px] font-bold text-amber-400 uppercase block">Appoint à Ajouter (Top-up)</span>
                    <div className="text-xl font-black text-amber-300 mt-0.5">
                      +{dernierCycle ? dernierCycle.volumeAppointNecessaireM3 : 25} <span className="text-xs font-normal text-slate-400">m³</span>
                    </div>
                    <span className="text-[10px] text-amber-400/80">Pour production suivante</span>
                  </div>

                  <div className="bg-slate-900/80 p-3 rounded-2xl border border-slate-800">
                    <span className="text-[10px] font-bold text-purple-400 uppercase block">Taux Moyen Recyclage</span>
                    <div className="text-xl font-black text-purple-300 mt-0.5">
                      {tauxMoyenRecyclage}%
                    </div>
                    <span className="text-[10px] text-purple-400/80">Économie d'eau réalisée</span>
                  </div>
                </div>
              );
            })()}

            {/* Tableau condensé des derniers cycles */}
            {waterCycles.length > 0 && (
              <div className="mt-4 pt-3 border-t border-sky-800/40 overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300 min-w-[700px]">
                  <thead>
                    <tr className="text-[10px] uppercase font-bold text-slate-400 border-b border-slate-800">
                      <th className="py-2 px-2.5">N° Cycle, Date & Heure</th>
                      <th className="py-2 px-2">Responsable & Shift</th>
                      <th className="py-2 px-2">Eau Injectée</th>
                      <th className="py-2 px-2 text-emerald-400">Eau Recyclée</th>
                      <th className="py-2 px-2 text-amber-400">Appoint Nécessaire</th>
                      <th className="py-2 px-2 text-center">Taux</th>
                      <th className="py-2 px-2">Observations</th>
                      <th className="py-2 px-2.5 text-right">Impression</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-medium">
                    {waterCycles.slice(0, 10).map(wc => (
                      <tr key={wc.id} className="hover:bg-white/5 transition-colors">
                        <td className="py-2.5 px-2.5 font-mono text-[11px] font-bold text-white">
                          <div className="text-sky-300 font-black">{wc.numeroCycle}</div>
                          <div className="text-[10px] text-slate-400 font-normal flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3 text-sky-400 inline shrink-0" />
                            <span>{wc.date} à {wc.heure || '10:00'}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-slate-200">
                          <div className="font-bold text-white">{wc.responsableNom}</div>
                          <div className="text-[10px] text-slate-400">{wc.shift === 'SHIFT_UNIQUE_JOURNEE' ? 'Shift Unique (08h-17h)' : (wc.shift || 'Shift Unique')}</div>
                        </td>
                        <td className="py-2.5 px-2 font-bold text-white">{wc.volumeInitialInjecteM3} m³</td>
                        <td className="py-2.5 px-2 font-bold text-emerald-400">+{wc.volumeRecupereM3} m³</td>
                        <td className="py-2.5 px-2 font-bold text-amber-400">+{wc.volumeAppointNecessaireM3} m³</td>
                        <td className="py-2.5 px-2 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            {wc.tauxRecyclagePourcent}%
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-[10px] text-slate-400 truncate max-w-[180px]" title={wc.observations}>
                          {wc.observations || '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => exportWaterRecyclingCyclePdf(wc)}
                            className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[10px] inline-flex items-center gap-1 transition-all shadow-xs cursor-pointer"
                            title="Imprimer cette Fiche de Recyclage Eau A4"
                          >
                            <Printer className="w-3 h-3 text-white" />
                            <span>Fiche A4</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* BANNIÈRE SPÉCIALE : LOTS D'ADDITIFS PRÉ-COMMANDÉS POUR TESTS USINE */}
          <div className="bg-gradient-to-r from-amber-500/10 via-indigo-500/10 to-emerald-500/10 border-2 border-amber-300 rounded-3xl p-4 sm:p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-amber-200/60">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-amber-500 text-slate-950 font-black">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-sm font-black text-slate-900">Additifs Pré-Commandés pour Tests Usine</h4>
                  <p className="text-[11px] text-slate-600">Quantités validées pour essais de fabrication • Prix unitaires modifiables manuellement</p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-black self-start sm:self-auto">
                Phase de Tests Prêts
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3">

              {/* 1. Eau de Procédé */}
              <div className="p-3 bg-white rounded-2xl border border-blue-200 shadow-xs flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold text-blue-600 uppercase">1. Eau de Procédé</span>
                  <div className="text-sm font-black text-slate-900 mt-0.5">Circuit Pulpeur<br/><span className="text-[10px] text-slate-400">Boucle Fermée</span></div>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-blue-700">450 F/m³</span>
                  <span className="text-[10px] text-slate-400">Procédé</span>
                </div>
              </div>

              {/* 2. AKD */}
              <div className="p-3 bg-white rounded-2xl border border-indigo-200 shadow-xs flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold text-indigo-600 uppercase">2. AKD (Alkyl Ketene Dimer)</span>
                  <div className="text-lg font-black text-slate-900 mt-0.5">200 <span className="text-xs font-bold text-slate-500">kg</span></div>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-indigo-700">1 850 F/kg</span>
                  <span className="text-[10px] text-slate-400">Hydrofuge</span>
                </div>
              </div>

              {/* 3. Amidon Cationique */}
              <div className="p-3 bg-white rounded-2xl border border-emerald-200 shadow-xs flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold text-emerald-600 uppercase">3. Amidon Cationique</span>
                  <div className="text-lg font-black text-slate-900 mt-0.5">500 <span className="text-xs font-bold text-slate-500">kg</span></div>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-700">650 F/kg</span>
                  <span className="text-[10px] text-slate-400">Liant</span>
                </div>
              </div>

              {/* 4. CMC */}
              <div className="p-3 bg-white rounded-2xl border border-violet-200 shadow-xs flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold text-violet-600 uppercase">4. CMC (Carboxymethyl Cellulose)</span>
                  <div className="text-lg font-black text-slate-900 mt-0.5">100 <span className="text-xs font-bold text-slate-500">kg</span></div>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-violet-700">1 450 F/kg</span>
                  <span className="text-[10px] text-slate-400">Rétention E466</span>
                </div>
              </div>

              {/* 5. Talc Industriel */}
              <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase">5. Talc Industriel (3000 mesh)</span>
                  <div className="text-lg font-black text-slate-900 mt-0.5">500 <span className="text-xs font-bold text-slate-500">kg</span></div>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-600">520 F/kg</span>
                  <span className="text-[10px] text-slate-400">Charge</span>
                </div>
              </div>

              {/* 6. Anti-mousse */}
              <div className="p-3 bg-white rounded-2xl border border-rose-200 shadow-xs flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold text-rose-600 uppercase">6. Anti-mousse Industriel</span>
                  <div className="text-lg font-black text-slate-900 mt-0.5">25 <span className="text-xs font-bold text-slate-500">L</span></div>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-rose-700">2 500 F/L</span>
                  <span className="text-[10px] text-slate-400">Anti-bulle</span>
                </div>
              </div>

            </div>
          </div>

          {/* TABLEAU DE BORD EXPLICATIF DES ADDITIFS (Demande explicite du client) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            
            {/* CARTOUCHE MAJEUR : COÛT GLOBAL DES ADDITIFS */}
            <div className="bg-gradient-to-br from-indigo-900 to-slate-950 p-4 sm:p-6 rounded-3xl text-white shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 sm:col-span-2">
              <div>
                <span className="text-[11px] font-black text-amber-400 uppercase tracking-wider block">
                  COÛT GLOBAL DES ADDITIFS EN MAGASIN (SYNTHÈSE FINANCIÈRE)
                </span>
                <div className="text-2xl sm:text-3xl font-black text-white mt-1.5 sm:mt-2">
                  {valeurGlobaleTousAdditifsFCFA.toLocaleString()} <span className="text-xs sm:text-sm font-bold text-slate-400">FCFA</span>
                </div>
                <p className="text-xs text-slate-300 mt-1 max-w-lg leading-relaxed">
                  Valeur totale immobilisée pour l'ensemble des additifs chimiques (Amidon, Colle AKD, Colorants, Résines) nécessaires au fonctionnement continu de l'usine.
                </p>
              </div>
              <div className="p-3 sm:p-4 rounded-2xl bg-indigo-500/20 text-amber-400 border border-indigo-500/30 self-start sm:self-auto shrink-0">
                <Sparkles className="w-6 h-6 sm:w-8 sm:h-8" />
              </div>
            </div>

            {/* Total Quantités */}
            <div className="bg-white p-4 sm:p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Volume Total Tous Additifs
                </span>
                <div className="text-2xl font-black text-slate-900 mt-2">
                  {totalKgLitresTousAdditifs.toLocaleString()} <span className="text-xs font-bold text-slate-500">kg / L</span>
                </div>
                <span className="text-[11px] text-indigo-700 font-bold block mt-1">
                  Réparti sur {listeAdditifs.length} intrants actifs
                </span>
              </div>
              <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                Incorporation dans la cuve d'homogénéisation Shuliy
              </div>
            </div>

          </div>

          {/* Tableau Récapitulatif : États de Stock, Coûts & Quantités des Additifs */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900 text-[10px] font-black uppercase tracking-wider mb-1">
                  Page 2 & 4 du Schéma Directeur Usine
                </div>
                <h3 className="text-base font-black text-slate-900">
                  Les 6 Additifs Officiels (Schéma Directeur Usine) & Seuil d'Alerte 25%
                </h3>
                <p className="text-xs text-slate-500">
                  1. Eau de Procédé • 2. AKD • 3. Amidon Cationique • 4. CMC • 5. Talc Industriel • 6. Anti-Mousse Defoamer — Coût unitaire & réapprovisionnement à 25%
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-5"># & Additif Officiel</th>
                    <th className="py-3 px-4">Fournisseur & Réf</th>
                    <th className="py-3 px-4 text-center">Stock Actuel</th>
                    <th className="py-3 px-4 text-center">Seuil Sécurité (25%)</th>
                    <th className="py-3 px-4 text-right">Coût / Unité (PMP)</th>
                    <th className="py-3 px-4 text-right">Valeur Stock</th>
                    <th className="py-3 px-5 text-center">Seuil d'Alerte 25%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {listeAdditifs.map((a, idx) => {
                    const pmp = a.coutMoyenAchatFCFA || 650;
                    const valeur = a.stockActuel * pmp;
                    const ratioSeuil = a.seuilSecurite > 0 ? (a.stockActuel / (a.seuilSecurite * 2)) : 1;
                    const isAlerte25 = a.stockActuel <= a.seuilSecurite || ratioSeuil <= 0.25;
                    const isVigilance = !isAlerte25 && ratioSeuil <= 0.40;

                    return (
                      <tr 
                        key={a.id} 
                        onClick={() => setSelectedAdditifId(a.id)}
                        className={`hover:bg-indigo-50/50 cursor-pointer transition-colors ${
                          selectedAdditifId === a.id ? 'bg-indigo-50/70' : ''
                        }`}
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded-lg bg-indigo-600 text-white font-black text-[10px] flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <div>
                              <strong className="text-slate-900 block text-xs">{ADDITIF_LABEL[a.id] || a.nom}</strong>
                              <span className="text-[10px] text-slate-400">
                                {a.id === 'mp-eau-08' ? 'Circuit pulpeur & boucle fermée recyclage' :
                                 a.id === 'mp-akd-03' ? 'Agent hydrophobe & imperméabilisation alvéoles (Great Uniontech)' :
                                 a.id === 'mp-amidon-cat-04' ? 'Rétention fibres & résistance humide (Cationic Starch for Papermaking)' :
                                 a.id === 'mp-cmc-05' ? 'Éther de cellulose anionique, liant E466 (Arshine Pharmaceutical)' :
                                 a.id === 'mp-talc-06' ? 'Silicate de magnésium hydraté, charge & lissage 3000 mesh' :
                                 a.id === 'mp-defoamer-07' ? 'Réduit tension superficielle & élimine mousse pulpeur' :
                                 'Additif de procédé'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-mono text-slate-700 text-[11px] block">{a.reference}</span>
                          <span className="text-[10px] text-slate-400 truncate max-w-[180px] block">
                            {a.fournisseurPrincipal || 'Fournisseur Certifié'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-black text-slate-900 text-sm">
                          {a.stockActuel.toLocaleString()} {a.uniteMesure}
                        </td>
                        <td className="py-3.5 px-4 text-center text-slate-500 font-bold">
                          {a.seuilSecurite} {a.uniteMesure}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <span className="font-bold text-slate-800">{pmp.toLocaleString()} FCFA</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingPriceAdditif(a);
                                setNewPriceValue(a.coutMoyenAchatFCFA || 650);
                              }}
                              className="px-1.5 py-0.5 bg-slate-100 hover:bg-indigo-100 text-indigo-700 rounded text-[10px] font-bold"
                              title="Corriger le coût unitaire"
                            >
                              ✏️
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-emerald-700 text-sm">
                          {valeur.toLocaleString()} FCFA
                        </td>
                        <td className="py-3.5 px-5 text-center">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black ${
                            isAlerte25 ? 'bg-red-100 text-red-800 border border-red-300 animate-pulse' :
                            isVigilance ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                            'bg-emerald-100 text-emerald-800'
                          }`}>
                            {isAlerte25 ? '🚨 SEUIL 25% ATTEINT' : isVigilance ? '⚠️ VIGILANCE (≤40%)' : '✓ NORMAL (>25%)'}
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

          {/* ══════════════════════════════════════════════════════════════════════
              JOURNAL DES ENTRÉES & SORTIES D'ADDITIFS (FILTRAGE PAR BOUTON D'ADDITIF)
              ══════════════════════════════════════════════════════════════════════ */}
          {activeAdditifTab === 'JOURNAL_MOUVEMENTS' && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden space-y-0">
            
            {/* Entête du Journal & Description */}
            <div className="p-4 sm:p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-slate-50 via-white to-indigo-50/30">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="p-2 rounded-xl bg-indigo-600 text-white shadow-sm">
                    <History className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-slate-900">
                      Journal des Entrées & Sorties d'Additifs
                    </h3>
                    <p className="text-xs text-slate-500">
                      Consultez l'historique complet ou filtrez en un clic par additif pour voir toutes ses entrées et sorties
                    </p>
                  </div>
                </div>
              </div>

              {/* Indicateur de filtre actif */}
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5">
                  <span>Vue :</span>
                  <strong className="text-indigo-700">
                    {selectedJournalAdditifId === 'TOUS' ? 'Tous les additifs' : (ADDITIF_LABEL[selectedJournalAdditifId] || selectedJournalAdditifId)}
                  </strong>
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900 text-[10px] font-black">
                    {filteredIntrantMovements.length} mvt(s)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => exportUnifiedMovementsJournalPdf(filteredIntrantMovements.map(m => ({
                    date: m.date,
                    heure: m.heure,
                    typeFlux: m.type === 'ENTREE_ACHAT' ? 'ENTREE' : 'SORTIE',
                    categorie: 'ADDITIF',
                    articleNom: m.intrantNom,
                    quantite: m.quantite,
                    unite: m.unite,
                    tiers: m.fournisseurNom || m.ligneProduction || 'Cuve Pulpeur',
                    intervenant: m.enregistrePar
                  })), `Journal des Additifs — ${selectedJournalAdditifId === 'TOUS' ? 'Tous' : (ADDITIF_LABEL[selectedJournalAdditifId] || selectedJournalAdditifId)}`, '#4F46E5')}
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 font-bold text-xs inline-flex items-center gap-1.5 border border-indigo-200 cursor-pointer shadow-xs transition-all"
                  title="Imprimer le journal des mouvements d'additifs A4"
                >
                  <Printer className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Imprimer Journal A4</span>
                </button>
              </div>
            </div>

            {/* ─── BARRE DES BOUTONS CLIQUABLES SUR CHAQUE ADDITIF (ADAPTÉE MOBILE & DESKTOP) ─── */}
            <div className="p-3 sm:p-5 bg-slate-50/70 border-b border-slate-200/80">
              <div className="text-[10px] sm:text-[11px] font-black text-slate-400 uppercase tracking-wider mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Filtrer par Additif :</span>
                </span>
                <span className="md:hidden text-[10px] text-indigo-600 font-bold bg-indigo-50 px-2 py-0.5 rounded-full">
                  👈 Glisser pour voir les 6 additifs
                </span>
              </div>
              
              {/* Barre déroulante tactile sur mobile (scroll horizontal avec snap) et grille fluide sur desktop */}
              <div className="flex md:flex-wrap items-center gap-1.5 sm:gap-2 overflow-x-auto pb-2 md:pb-0 scroll-smooth snap-x">
                {JOURNAL_ADDITIF_BUTTONS.map(btn => {
                  const isSelected = selectedJournalAdditifId === btn.id;
                  const countObj = countsPerAdditif[btn.id] || { total: 0, entrees: 0, sorties: 0 };

                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setSelectedJournalAdditifId(btn.id)}
                      className={`snap-start shrink-0 whitespace-nowrap px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl sm:rounded-2xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer border ${
                        isSelected
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-500/25 scale-[1.02]'
                          : 'bg-white hover:bg-slate-100/90 text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="text-xs sm:text-sm">{btn.icon}</span>
                      <span>{btn.label}</span>
                      <span className={`px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black transition-colors ${
                        isSelected 
                          ? 'bg-white/20 text-white' 
                          : countObj.total > 0 ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-slate-100 text-slate-400'
                      }`}>
                        {countObj.total}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ─── FICHE DE SYNTHÈSE SI UN ADDITIF PARTICULIER EST SÉLECTIONNÉ ─── */}
            {activeJournalAdditif && (
              <div className="p-3 sm:p-5 bg-gradient-to-r from-indigo-500/10 via-white to-emerald-500/10 border-b border-slate-200">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
                  
                  {/* Identité additif */}
                  <div className="flex items-start gap-2.5 sm:gap-3">
                    <span className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-indigo-600 text-white font-black text-base sm:text-lg shadow-sm shrink-0">
                      {selectedJournalAdditifId === 'mp-eau-08' ? '💧' :
                       selectedJournalAdditifId === 'mp-akd-03' ? '🧪' :
                       selectedJournalAdditifId === 'mp-amidon-cat-04' ? '🌾' :
                       selectedJournalAdditifId === 'mp-cmc-05' ? '🧬' :
                       selectedJournalAdditifId === 'mp-talc-06' ? '⛰️' : '🫧'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded-md">
                          Additif Actuel
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono font-bold truncate">
                          {activeJournalAdditif.reference}
                        </span>
                      </div>
                      <h4 className="text-xs sm:text-base font-black text-slate-900 mt-0.5">
                        {activeJournalAdditif.nom}
                      </h4>
                      <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                        Fournisseur habituel : <span className="font-semibold text-slate-700">{activeJournalAdditif.fournisseurPrincipal}</span>
                      </p>
                    </div>
                  </div>

                  {/* 3 mini cartes métriques pour cet additif */}
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-3 text-center">
                    <div className="bg-white p-2 sm:p-3 rounded-xl sm:rounded-2xl border border-emerald-200 shadow-2xs">
                      <span className="text-[9px] sm:text-[10px] font-bold text-emerald-700 block truncate">Entrées</span>
                      <strong className="text-[11px] sm:text-sm font-black text-emerald-800 block truncate">
                        +{countsPerAdditif[activeJournalAdditif.id]?.qteEntrees || 0} {activeJournalAdditif.unite}
                      </strong>
                      <span className="text-[9px] sm:text-[10px] text-emerald-600 block">
                        ({countsPerAdditif[activeJournalAdditif.id]?.entrees || 0} bon(s))
                      </span>
                    </div>

                    <div className="bg-white p-2 sm:p-3 rounded-xl sm:rounded-2xl border border-amber-200 shadow-2xs">
                      <span className="text-[9px] sm:text-[10px] font-bold text-amber-800 block truncate">Sorties</span>
                      <strong className="text-[11px] sm:text-sm font-black text-amber-900 block truncate">
                        -{countsPerAdditif[activeJournalAdditif.id]?.qteSorties || 0} {activeJournalAdditif.unite}
                      </strong>
                      <span className="text-[9px] sm:text-[10px] text-amber-700 block">
                        ({countsPerAdditif[activeJournalAdditif.id]?.sorties || 0} sortie(s))
                      </span>
                    </div>

                    <div className="bg-white p-2 sm:p-3 rounded-xl sm:rounded-2xl border border-indigo-200 shadow-2xs">
                      <span className="text-[9px] sm:text-[10px] font-bold text-indigo-700 block truncate">Stock</span>
                      <strong className="text-[11px] sm:text-sm font-black text-indigo-950 block truncate">
                        {activeJournalAdditif.stockActuel} {activeJournalAdditif.unite}
                      </strong>
                      <span className="text-[9px] sm:text-[10px] text-slate-500 block truncate">
                        PMP: {(activeJournalAdditif.coutMoyenAchatFCFA || 650).toLocaleString()} F
                      </span>
                    </div>
                  </div>

                  {/* Actions directes pour cet additif (pleine largeur sur mobile) */}
                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAdditifId(activeJournalAdditif.id);
                        setShowAdditifEntreeModal(true);
                      }}
                      className="px-2.5 sm:px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] sm:text-xs flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ Achat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAdditifId(activeJournalAdditif.id);
                        setShowAdditifSortieModal(true);
                      }}
                      className="px-2.5 sm:px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[11px] sm:text-xs flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                      <span>- Expression Besoin</span>
                    </button>
                  </div>

                </div>
              </div>
            )}

            {/* ─── FILTRES SECONDAIRES (TYPE & RECHERCHE) ───────────────────────── */}
            <div className="p-3 sm:p-4 bg-white border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 mr-1">Type :</span>
                <button
                  type="button"
                  onClick={() => setJournalTypeFilter('TOUS')}
                  className={`px-2.5 sm:px-3 py-1 rounded-xl text-[11px] sm:text-xs font-bold transition-all ${
                    journalTypeFilter === 'TOUS'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Tous ({filteredIntrantMovements.length})
                </button>
                <button
                  type="button"
                  onClick={() => setJournalTypeFilter('ENTREE_ACHAT')}
                  className={`px-2.5 sm:px-3 py-1 rounded-xl text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1 ${
                    journalTypeFilter === 'ENTREE_ACHAT'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  <span>📥 Entrées</span>
                </button>
                <button
                  type="button"
                  onClick={() => setJournalTypeFilter('SORTIE_PRODUCTION')}
                  className={`px-2.5 sm:px-3 py-1 rounded-xl text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1 ${
                    journalTypeFilter === 'SORTIE_PRODUCTION'
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  <span>📤 Sorties</span>
                </button>
              </div>

              {/* Recherche textuelle */}
              <div className="relative w-full sm:w-auto sm:min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={journalSearchQuery}
                  onChange={e => setJournalSearchQuery(e.target.value)}
                  placeholder="Rechercher n° bon, tiers..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
                {journalSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setJournalSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            {/* ─── 1. VUE MOBILE DÉDIÉE : CARTES TACTILES COMPACTES (AFFICHÉE SUR SMARTPHONE) ─── */}
            <div className="block md:hidden p-3 space-y-2.5 bg-slate-50/50">
              {filteredIntrantMovements.length === 0 ? (
                <div className="py-8 text-center bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                  <div className="text-2xl">📦</div>
                  <p className="font-bold text-slate-800 text-xs">
                    Aucun mouvement trouvé pour {activeJournalAdditif ? activeJournalAdditif.nom : 'cette sélection'}.
                  </p>
                </div>
              ) : (
                filteredIntrantMovements.map(m => {
                  const isEntree = m.type === 'ENTREE_ACHAT';
                  const additifKey = getAdditifKeyForMovement(m);
                  const labelCourt = ADDITIF_LABEL[additifKey];

                  return (
                    <div 
                      key={m.id} 
                      className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-2xs space-y-2"
                    >
                      {/* Ligne 1 : Type de flux + Réf & Date */}
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black inline-flex items-center gap-1 ${
                          isEntree 
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' 
                            : 'bg-amber-100 text-amber-900 border border-amber-200'
                        }`}>
                          <span>{isEntree ? '📥 Entrée Achat' : '📤 Expression des Besoins Additifs'}</span>
                        </span>

                        <span className="font-mono font-bold text-[10px] text-slate-500">
                          {m.numeroMouvement}
                        </span>
                      </div>

                      {/* Ligne 2 : Additif concerné & Quantité géante */}
                      <div className="flex items-start justify-between gap-2 pt-0.5">
                        <div className="min-w-0 flex-1">
                          <h5 className="font-black text-xs text-slate-900 leading-tight">
                            {m.intrantNom}
                          </h5>
                          {labelCourt && (
                            <span className="text-[10px] text-indigo-700 font-bold block mt-0.5">
                              {labelCourt}
                            </span>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          <span className={`text-sm font-black inline-block px-2 py-0.5 rounded-lg ${
                            isEntree ? 'text-emerald-700 bg-emerald-50' : 'text-amber-800 bg-amber-50'
                          }`}>
                            {isEntree ? `+${m.quantite} ${m.unite}` : `-${m.quantite} ${m.unite}`}
                          </span>
                          {m.prixUnitaireFCFA && (
                            <span className="text-[9px] text-slate-400 block mt-0.5">
                              {m.prixUnitaireFCFA.toLocaleString()} F/{m.unite}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Ligne 3 : Tiers / Ligne & Intervenant */}
                      <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
                        <div className="truncate flex-1 mr-2">
                          <span className="font-bold text-slate-700">Tiers :</span> {m.fournisseurNom || m.ligneProduction || 'Cuve Pulpeur'}
                        </div>
                        <div className="shrink-0 flex items-center gap-1 text-slate-600 font-semibold">
                          <UserIcon className="w-2.5 h-2.5 text-slate-400" />
                          <span>{m.enregistrePar?.split(' ')[0] || 'Opérateur'}</span>
                        </div>
                      </div>

                      {/* Ligne 4 : Date & Statut */}
                      <div className="flex items-center justify-between text-[9px] text-slate-400 pt-0.5">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-2.5 h-2.5 text-slate-400" />
                          <span>{m.date} {m.heure ? `(${m.heure})` : ''}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.2 rounded">
                            ✓ Validé
                          </span>
                          <button
                            type="button"
                            onClick={() => exportIntrantStockMovementPdf(m, '#4F46E5')}
                            className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-[9px] inline-flex items-center gap-1 border border-indigo-200 cursor-pointer"
                            title="Imprimer la fiche A4"
                          >
                            <Printer className="w-2.5 h-2.5 text-indigo-600" />
                            <span>A4</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* ─── 2. VUE TABLEAU TABLETTE & DESKTOP (AFFICHÉE SUR ÉCRAN ≥ 768px) ─── */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-5">Réf & Date</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Additif Concerné</th>
                    <th className="py-3 px-4 text-center">Quantité</th>
                    <th className="py-3 px-4">Tiers / Fournisseur / Ligne</th>
                    <th className="py-3 px-4">Enregistré par</th>
                    <th className="py-3 px-5 text-center">Statut</th>
                    <th className="py-3 px-4 text-right">Impression</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredIntrantMovements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center">
                        <div className="max-w-md mx-auto space-y-3">
                          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 mx-auto flex items-center justify-center font-bold text-xl">
                            {activeJournalAdditif ? '🧪' : '📦'}
                          </div>
                          <div className="space-y-1">
                            <p className="font-bold text-slate-800 text-sm">
                              Aucun mouvement enregistré pour {activeJournalAdditif ? activeJournalAdditif.nom : 'cette sélection'}.
                            </p>
                            <p className="text-xs text-slate-400">
                              Enregistrez une entrée de commande fournisseur ou effectuez une expression des besoins additifs pour le pulpeur.
                            </p>
                          </div>
                          {activeJournalAdditif && (
                            <div className="flex items-center justify-center gap-2 pt-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedAdditifId(activeJournalAdditif.id);
                                  setShowAdditifEntreeModal(true);
                                }}
                                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition-colors"
                              >
                                + Enregistrer une Entrée Achat
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedAdditifId(activeJournalAdditif.id);
                                  setShowAdditifSortieModal(true);
                                }}
                                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
                              >
                                - Enregistrer une Expression des Besoins Additifs
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredIntrantMovements.map(m => {
                      const isEntree = m.type === 'ENTREE_ACHAT';
                      const additifKey = getAdditifKeyForMovement(m);
                      const labelCourt = ADDITIF_LABEL[additifKey];

                      return (
                        <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 px-5">
                            <span className="font-mono font-bold text-slate-900 text-[11px] block">{m.numeroMouvement}</span>
                            <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              <span>{m.date} {m.heure ? `à ${m.heure}` : ''}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black inline-flex items-center gap-1.5 shadow-2xs ${
                              isEntree ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-amber-100 text-amber-900 border border-amber-200'
                            }`}>
                              <span>{isEntree ? '📥 Entrée Achat' : '📤 Expression des Besoins Additifs'}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-900">
                              {m.intrantNom}
                            </div>
                            {labelCourt && (
                              <div className="text-[10px] text-indigo-700 font-semibold mt-0.5">
                                • {labelCourt}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className={`text-sm font-black inline-block px-2.5 py-0.5 rounded-lg ${
                              isEntree ? 'text-emerald-700 bg-emerald-50' : 'text-amber-800 bg-amber-50'
                            }`}>
                              {isEntree ? `+${m.quantite} ${m.unite}` : `-${m.quantite} ${m.unite}`}
                            </span>
                            {m.prixUnitaireFCFA && (
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {m.prixUnitaireFCFA.toLocaleString()} FCFA / {m.unite}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600">
                            <div className="font-medium text-slate-800">
                              {m.fournisseurNom || m.ligneProduction || 'Cuve Homogénéisation'}
                            </div>
                            {m.paysProvenance && (
                              <div className="text-[10px] text-slate-400">
                                Provenance : {m.paysProvenance}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-slate-700">
                            <div className="flex items-center gap-1.5">
                              <UserIcon className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="font-semibold">{m.enregistrePar}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-center">
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              ✓ Validé
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => exportIntrantStockMovementPdf(m, '#4F46E5')}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-[10px] inline-flex items-center gap-1 border border-indigo-200 cursor-pointer shadow-xs transition-all"
                              title="Imprimer le bon A4"
                            >
                              <Printer className="w-3 h-3 text-indigo-600" />
                              <span>Fiche A4</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pied de tableau récapitulatif */}
            <div className="p-3 sm:p-3.5 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-500 gap-2">
              <div>
                Affichage de <strong className="text-slate-800">{filteredIntrantMovements.length}</strong> mouvement(s)
                {selectedJournalAdditifId !== 'TOUS' && (
                  <span> pour <strong className="text-indigo-700">{ADDITIF_LABEL[selectedJournalAdditifId] || selectedJournalAdditifId}</strong></span>
                )}
              </div>
              <div className="flex items-center gap-4 text-[11px]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>Entrées Achat</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  <span>Expressions des Besoins Additifs</span>
                </span>
              </div>
            </div>

          </div>

          )}

          {/* ══════════════════════════════════════════════════════════════════
              AUDITS & TRAÇABILITÉ DÉDIÉS : ADDITIFS CHIMIQUES
              ══════════════════════════════════════════════════════════════════ */}
          {activeAdditifTab === 'AUDITS' && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-indigo-600" />
                    <h3 className="text-base font-black text-slate-900">
                      Registre d'Audit Spécifique : Additifs Chimiques
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Historique légal des entrées en magasin, expressions des besoins additifs et ajustements de prix unitaire
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const additifAudits = stockAuditLogs.filter(l => 
                      l.action.includes('ADDITIF') || l.entite.includes('ADDITIF') || (l.description && (
                        l.description.toLowerCase().includes('amidon') || 
                        l.description.toLowerCase().includes('akd') || 
                        l.description.toLowerCase().includes('cmc') || 
                        l.description.toLowerCase().includes('talc') || 
                        l.description.toLowerCase().includes('defoamer') || 
                        l.description.toLowerCase().includes('eau')
                      ))
                    );
                    exportAuditRegisterPdf(additifAudits, "Registre d'Audit - Additifs Chimiques & Eau", '#4F46E5');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs cursor-pointer self-start sm:self-auto"
                  title="Exporter le registre d'audit Additifs en PDF A4"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimer Registre A4</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                    <tr>
                      <th className="py-3 px-5">Date & Heure</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Intervenant</th>
                      <th className="py-3 px-5">Description</th>
                      <th className="py-3 px-4 text-right">Impression</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {stockAuditLogs.filter(l => 
                      l.action.includes('ADDITIF') || l.entite.includes('ADDITIF') || (l.description && (
                        l.description.toLowerCase().includes('amidon') || 
                        l.description.toLowerCase().includes('akd') || 
                        l.description.toLowerCase().includes('cmc') || 
                        l.description.toLowerCase().includes('talc') || 
                        l.description.toLowerCase().includes('defoamer') || 
                        l.description.toLowerCase().includes('eau')
                      ))
                    ).map(log => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-3 px-5 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                          <div className="flex items-center gap-1.5 font-bold text-slate-900">
                            <Clock className="w-3 h-3 text-indigo-500" />
                            <span>{new Date(log.timestamp).toLocaleDateString('fr-FR')}</span>
                          </div>
                          <span className="text-[10px] text-slate-400">
                            à {new Date(log.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-100 text-indigo-900">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-bold text-slate-900">
                          {log.userNom}
                        </td>
                        <td className="py-3 px-5 text-slate-700">
                          {log.description}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => exportAuditLogPdf(log, '#4F46E5')}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-900 font-bold text-[10px] inline-flex items-center gap-1 transition-all border border-indigo-200 cursor-pointer shadow-xs"
                            title="Imprimer cette fiche d'audit en A4"
                          >
                            <Printer className="w-3 h-3 text-indigo-700" />
                            <span>Fiche A4</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 1 : ENTRÉE MATIÈRE PREMIÈRE (FOURNISSEUR OU COLLECTÉE)
          ══════════════════════════════════════════════════════════════════════ */}
      {showMpEntreeModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-4 sm:p-7 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-emerald-600 text-white font-black shadow-md">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900">Nouvelle Réception Matière Première</h3>
                  <p className="text-xs text-slate-500">
                    Pesée quai pont-bascule, traçabilité transport et localisation • Tri obligatoire avant admission en stock utile
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setShowMpEntreeModal(false)} 
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveMpEntree} className="mt-5 space-y-5">
              
              {/* Étape 1 : Choix entre Fournisseur et Collectée */}
              <div>
                <label className="block text-[11px] font-black text-slate-700 uppercase tracking-wider mb-2">
                  1. Mode d'Approvisionnement
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setMpEntreeMode('FOURNISSEUR')}
                    className={`p-3.5 rounded-2xl border-2 text-xs font-black flex items-center justify-center gap-2.5 transition-all ${
                      mpEntreeMode === 'FOURNISSEUR'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-md'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                    <span>🚚 1. Livraison Fournisseur</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMpEntreeMode('COLLECTEE')}
                    className={`p-3.5 rounded-2xl border-2 text-xs font-black flex items-center justify-center gap-2.5 transition-all ${
                      mpEntreeMode === 'COLLECTEE'
                        ? 'bg-purple-600 text-white border-purple-600 shadow-md'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Boxes className="w-4 h-4" />
                    <span>🚐 2. Collecte par l'Usine</span>
                  </button>
                </div>
              </div>

              {/* RENSEIGNEMENTS FOURNISSEUR & LOCALISATION */}
              {mpEntreeMode === 'FOURNISSEUR' && (
                <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-blue-900 uppercase tracking-wider flex items-center gap-2">
                      <Truck className="w-4 h-4 text-blue-700" />
                      Informations Fournisseur, Localisation & Transport
                    </h4>
                    <span className="text-[10px] text-blue-700 font-bold bg-blue-100 px-2 py-0.5 rounded-full">
                      Tarif Réf : 250 FCFA / kg
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Nom de l'Entreprise Fournisseur</label>
                      <input
                        type="text"
                        value={mpEntreeForm.fournisseurNom}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, fournisseurNom: e.target.value })}
                        placeholder="Ex: SONACOS Dakar, SIPS, Papeterie du Sénégal"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Téléphone Fournisseur</label>
                      <input
                        type="text"
                        value={mpEntreeForm.fournisseurContact}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, fournisseurContact: e.target.value })}
                        placeholder="Ex: +221 77 654 32 10"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>
                  </div>

                  {/* Localisation Fournisseur (Exigence Client) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-red-500" />
                        Localisation / Adresse du Fournisseur
                      </label>
                      <input
                        type="text"
                        value={mpEntreeForm.fournisseurAdresse}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, fournisseurAdresse: e.target.value })}
                        placeholder="Ex: Zone Industrielle Mbao, Km 18, Dakar"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Société de Transport / Transporteur</label>
                      <input
                        type="text"
                        value={mpEntreeForm.transporteur}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, transporteur: e.target.value })}
                        placeholder="Ex: Transports Ba & Frères"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>
                  </div>

                  {/* Capture Géolocalisation GPS & Itinéraire Google Maps (Exigence Client Audio) */}
                  <div className="p-3.5 rounded-2xl bg-blue-100/70 border border-blue-200 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-black text-blue-950">
                        <Compass className="w-4 h-4 text-blue-700 shrink-0" />
                        <span>Position GPS & Calcul Altitude (Fournisseur)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCaptureGps}
                          disabled={isCapturingGps}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-sm active:scale-95 transition-all"
                        >
                          <Crosshair className={`w-3.5 h-3.5 ${isCapturingGps ? 'animate-spin' : ''}`} />
                          <span>{isCapturingGps ? 'Capture en cours...' : '📍 Capturer Emplacement GPS'}</span>
                        </button>
                        {mpEntreeForm.latitude && mpEntreeForm.longitude && (
                          <a
                            href={`https://www.google.com/maps?q=${mpEntreeForm.latitude},${mpEntreeForm.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold border border-slate-300 transition-all shadow-2xs"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
                            <span>Itinéraire Maps</span>
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Latitude</label>
                        <input
                          type="text"
                          value={mpEntreeForm.latitude}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, latitude: e.target.value })}
                          placeholder="14.716700"
                          className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Longitude</label>
                        <input
                          type="text"
                          value={mpEntreeForm.longitude}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, longitude: e.target.value })}
                          placeholder="-17.467700"
                          className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Altitude calculée</label>
                        <input
                          type="text"
                          value={mpEntreeForm.altitude}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, altitude: e.target.value })}
                          placeholder="24 m"
                          className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-mono font-bold text-emerald-700"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Chauffeur, Téléphone & Matricule */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Nom du Chauffeur</label>
                      <input
                        type="text"
                        value={mpEntreeForm.chauffeurNom}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, chauffeurNom: e.target.value })}
                        placeholder="Ex: Alioune Badara Fall"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Tél Chauffeur</label>
                      <input
                        type="text"
                        value={mpEntreeForm.chauffeurTel}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, chauffeurTel: e.target.value })}
                        placeholder="Ex: +221 70 889 45 12"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Immatriculation (Matricule)</label>
                      <input
                        type="text"
                        value={mpEntreeForm.vehiculeImmatriculation}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, vehiculeImmatriculation: e.target.value })}
                        placeholder="Ex: DK-4581-BB"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-mono font-bold"
                      />
                    </div>
                  </div>

                  {/* Justificatifs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">N° Bon Pesée Pont-Bascule</label>
                      <input
                        type="text"
                        value={mpEntreeForm.numeroBonPesee}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, numeroBonPesee: e.target.value })}
                        placeholder="Ex: PONT-2026-1045"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">N° Facture / BL Fournisseur</label>
                      <input
                        type="text"
                        value={mpEntreeForm.numeroFactureFournisseur}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, numeroFactureFournisseur: e.target.value })}
                        placeholder="Ex: FAC-FOURN-781"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-mono"
                      />
                    </div>
                  </div>

                  {/* Prise en charge transport */}
                  <div className="pt-2 border-t border-blue-200">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={mpEntreeForm.priseEnChargeTransport}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, priseEnChargeTransport: e.target.checked })}
                        className="w-4 h-4 rounded text-blue-600"
                      />
                      <span>Prise en charge du transport par l'Usine ?</span>
                    </label>

                    {mpEntreeForm.priseEnChargeTransport && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2.5">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">Frais de Transport Pris en Charge (FCFA)</label>
                          <input
                            type="number"
                            value={mpEntreeForm.coutTransportFCFA}
                            onChange={e => setMpEntreeForm({ ...mpEntreeForm, coutTransportFCFA: Number(e.target.value) })}
                            className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                          />
                        </div>
                        <div className="flex items-end">
                          <span className="text-[11px] text-blue-800 bg-blue-100/70 p-2 rounded-xl block w-full">
                            Ce montant sera ajouté au coût total d'acquisition du lot pour calculer le prix de revient réel.
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* RENSEIGNEMENTS COLLECTE USINE & LOCALISATION */}
              {mpEntreeMode === 'COLLECTEE' && (
                <div className="p-4 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-purple-900 uppercase tracking-wider flex items-center gap-2">
                      <Boxes className="w-4 h-4 text-purple-700" />
                      Mission de Collecte Interne par l'Usine
                    </h4>
                    <span className="text-[10px] text-purple-700 font-bold bg-purple-100 px-2.5 py-0.5 rounded-full">
                      CDC Section 6.2
                    </span>
                  </div>

                  {/* Choix Gratuit vs Payant */}
                  <div className="p-3 rounded-xl bg-white border border-purple-200 space-y-2">
                    <label className="block text-[11px] font-black text-purple-900 uppercase tracking-wider">
                      Modalité Financière de la Collecte :
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setCollecteType('GRATUITE')}
                        className={`p-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                          collecteType === 'GRATUITE'
                            ? 'bg-purple-700 text-white shadow-sm'
                            : 'bg-slate-50 text-purple-900 border border-purple-200'
                        }`}
                      >
                        <span>🎁 1. Gratuite (Débarras 0 FCFA/kg)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCollecteType('PAYANTE')}
                        className={`p-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                          collecteType === 'PAYANTE'
                            ? 'bg-purple-700 text-white shadow-sm'
                            : 'bg-slate-50 text-purple-900 border border-purple-200'
                        }`}
                      >
                        <span>💵 2. Payante (Achat Négocié)</span>
                      </button>
                    </div>
                  </div>

                  {/* Agent Usine & Site Collecté */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Agent de Collecte Usine (Nom)</label>
                      <input
                        type="text"
                        value={mpEntreeForm.agentCollecteNom}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, agentCollecteNom: e.target.value })}
                        placeholder="Ex: Moussa Diop (Agent Usine)"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Tél Agent Usine</label>
                      <input
                        type="text"
                        value={mpEntreeForm.agentCollecteTel}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, agentCollecteTel: e.target.value })}
                        placeholder="Ex: +221 77 623 88 90"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>
                  </div>

                  {/* Entreprise & Localisation Site Collecté */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Entreprise / Site Collecté</label>
                      <input
                        type="text"
                        value={mpEntreeForm.siteEntrepriseCollectee}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, siteEntrepriseCollectee: e.target.value })}
                        placeholder="Ex: Imprimerie Tandian, Supermarché Auchan"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-red-500" />
                        Localisation / Adresse du Site (Optionnelle)
                      </label>
                      <input
                        type="text"
                        value={mpEntreeForm.siteCollecteAdresse}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, siteCollecteAdresse: e.target.value })}
                        placeholder="Ex: Km 24, Rufisque Nord, Dakar (Optionnel)"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>
                  </div>

                  {/* Capture Géolocalisation GPS & Itinéraire Google Maps (Optionnelle) */}
                  <div className="p-3.5 rounded-2xl bg-purple-100/70 border border-purple-200 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-black text-purple-950">
                        <Compass className="w-4 h-4 text-purple-700 shrink-0" />
                        <span>Position GPS & Calcul Altitude (Optionnelle)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCaptureGps}
                          disabled={isCapturingGps}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-bold shadow-sm active:scale-95 transition-all"
                        >
                          <Crosshair className={`w-3.5 h-3.5 ${isCapturingGps ? 'animate-spin' : ''}`} />
                          <span>{isCapturingGps ? 'Capture en cours...' : '📍 Capturer GPS (Optionnel)'}</span>
                        </button>
                        {mpEntreeForm.latitude && mpEntreeForm.longitude && (
                          <a
                            href={`https://www.google.com/maps?q=${mpEntreeForm.latitude},${mpEntreeForm.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold border border-slate-300 transition-all shadow-2xs"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-purple-600" />
                            <span>Itinéraire Maps</span>
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Latitude</label>
                        <input
                          type="text"
                          value={mpEntreeForm.latitude}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, latitude: e.target.value })}
                          placeholder="14.716700"
                          className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Longitude</label>
                        <input
                          type="text"
                          value={mpEntreeForm.longitude}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, longitude: e.target.value })}
                          placeholder="-17.467700"
                          className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Altitude calculée</label>
                        <input
                          type="text"
                          value={mpEntreeForm.altitude}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, altitude: e.target.value })}
                          placeholder="24 m"
                          className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-mono font-bold text-emerald-700"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Structure & Fiche */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Structure de Collecte</label>
                      <input
                        type="text"
                        value={mpEntreeForm.structureCollecte}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, structureCollecte: e.target.value })}
                        placeholder="Ex: Imprimerie, Cartonnerie, Supermarché"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">N° Fiche Collecte</label>
                      <input
                        type="text"
                        value={mpEntreeForm.numeroFicheCollecte}
                        onChange={e => setMpEntreeForm({ ...mpEntreeForm, numeroFicheCollecte: e.target.value })}
                        placeholder="Ex: COL-2026-089"
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-mono"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">Départ</label>
                        <input
                          type="time"
                          value={mpEntreeForm.heureDepart}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, heureDepart: e.target.value })}
                          className="w-full text-xs p-2 rounded-xl border border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">Retour</label>
                        <input
                          type="time"
                          value={mpEntreeForm.heureRetour}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, heureRetour: e.target.value })}
                          className="w-full text-xs p-2 rounded-xl border border-slate-300"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Flotte Véhicule pour Collecte */}
                  <div className="p-3 rounded-xl bg-white border border-purple-200 space-y-2.5">
                    <label className="block text-[11px] font-black text-purple-950 uppercase tracking-wider">
                      Véhicule Utilisé pour la Collecte :
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">Type de Flotte</label>
                        <select
                          value={mpEntreeForm.vehiculeType}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, vehiculeType: e.target.value as any })}
                          className="w-full text-xs p-2 rounded-xl border border-slate-300 font-medium"
                        >
                          <option value="VEHICULE_LOCATION">Véhicule de Location (Prestataire)</option>
                          <option value="VEHICULE_USINE">Véhicule Propre Usine</option>
                        </select>
                      </div>

                      {mpEntreeForm.vehiculeType === 'VEHICULE_LOCATION' ? (
                        <>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">Nom du Loueur / Prestataire</label>
                            <input
                              type="text"
                              value={mpEntreeForm.loueurNom}
                              onChange={e => setMpEntreeForm({ ...mpEntreeForm, loueurNom: e.target.value })}
                              placeholder="Ex: Transport Ndiaye Frères"
                              className="w-full text-xs p-2 rounded-xl border border-slate-300 font-medium"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">Coût de Location (FCFA)</label>
                            <input
                              type="number"
                              value={mpEntreeForm.coutTransportFCFA}
                              onChange={e => setMpEntreeForm({ ...mpEntreeForm, coutTransportFCFA: Number(e.target.value) })}
                              className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                            />
                          </div>
                        </>
                      ) : (
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">Immatriculation Camion Usine</label>
                          <input
                            type="text"
                            value={mpEntreeForm.vehiculeImmatriculation}
                            onChange={e => setMpEntreeForm({ ...mpEntreeForm, vehiculeImmatriculation: e.target.value })}
                            placeholder="Ex: DK-1024-AA (Camion Benne Usine)"
                            className="w-full text-xs p-2 rounded-xl border border-slate-300 font-mono font-bold"
                          />
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">Chauffeur</label>
                        <input
                          type="text"
                          value={mpEntreeForm.chauffeurNom}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, chauffeurNom: e.target.value })}
                          placeholder="Ex: Alioune Badara Fall"
                          className="w-full text-xs p-2 rounded-xl border border-slate-300 font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">Matricule / Immatriculation</label>
                        <input
                          type="text"
                          value={mpEntreeForm.vehiculeImmatriculation}
                          onChange={e => setMpEntreeForm({ ...mpEntreeForm, vehiculeImmatriculation: e.target.value })}
                          placeholder="Ex: DK-4581-BB"
                          className="w-full text-xs p-2 rounded-xl border border-slate-300 font-mono font-bold"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION PESÉE PONT-BASCULE & VALORISATION MATIÈRE */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
                    <Scale className="w-4 h-4 text-emerald-600" />
                    Données de Pesée Pont-Bascule & Valorisation
                  </h4>
                  <span className="text-[10px] text-slate-500 font-bold">Pesée brute sur quai usine</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Type de Papier / Carton Réceptionné</label>
                    <select
                      value={mpEntreeForm.typePapierCarton}
                      onChange={e => setMpEntreeForm({ ...mpEntreeForm, typePapierCarton: e.target.value })}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold bg-white"
                    >
                      <option value="Balles OCC (Carton ondulé recyclé standard)">Balles OCC (Carton ondulé recyclé standard)</option>
                      <option value="Papiers Journaux & Magazines">Papiers Journaux & Magazines</option>
                      <option value="Carton Kraft Brun de Récupération">Carton Kraft Brun de Récupération</option>
                      <option value="Rognures Blanches d'Imprimerie">Rognures Blanches d'Imprimerie</option>
                      <option value="Papiers & Cartons Mixtes">Papiers & Cartons Mixtes</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Quantité Déclarée Fournisseur (kg)</label>
                    <input
                      type="number"
                      min="1"
                      value={mpEntreeForm.quantiteDeclareeKg}
                      onChange={e => setMpEntreeForm({ ...mpEntreeForm, quantiteDeclareeKg: Number(e.target.value) })}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold bg-white"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-black text-emerald-950 mb-1">
                      Quantité Brute Pesée au Pont-Bascule (kg)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={mpEntreeForm.quantiteBruteReceptionneeKg}
                      onChange={e => setMpEntreeForm({ ...mpEntreeForm, quantiteBruteReceptionneeKg: Number(e.target.value) })}
                      className="w-full text-xs p-2.5 rounded-xl border-2 border-emerald-500 bg-emerald-50/60 font-black text-slate-900"
                      required
                    />
                    <span className="text-[10px] text-emerald-700 block mt-0.5 font-bold">Pesée certifiée au pont-bascule</span>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Prix Unitaire Matière (FCFA / kg)
                    </label>
                    <input
                      type="number"
                      disabled={mpEntreeMode === 'COLLECTEE' && collecteType === 'GRATUITE'}
                      value={mpEntreeMode === 'COLLECTEE' && collecteType === 'GRATUITE' ? 0 : mpEntreeForm.prixUnitaireKg}
                      onChange={e => setMpEntreeForm({ ...mpEntreeForm, prixUnitaireKg: Number(e.target.value) })}
                      className={`w-full text-xs p-2.5 rounded-xl border font-bold ${
                        mpEntreeMode === 'COLLECTEE' && collecteType === 'GRATUITE'
                          ? 'bg-slate-100 text-slate-400 border-slate-200'
                          : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                    {mpEntreeMode === 'COLLECTEE' && collecteType === 'GRATUITE' ? (
                      <span className="text-[10px] text-emerald-700 font-black block mt-0.5">0 FCFA / kg (Débarras d'entreprise)</span>
                    ) : (
                      <span className="text-[10px] text-slate-500 block mt-0.5">Réf usine : 250 FCFA / kg</span>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Magasinier Réceptionnaire</label>
                    <input
                      type="text"
                      value={mpEntreeForm.magasinierReception}
                      onChange={e => setMpEntreeForm({ ...mpEntreeForm, magasinierReception: e.target.value })}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-semibold bg-white"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Observations Réception Quai</label>
                  <input
                    type="text"
                    value={mpEntreeForm.observations}
                    onChange={e => setMpEntreeForm({ ...mpEntreeForm, observations: e.target.value })}
                    placeholder="Humidité apparente, état des balles, contrôle visuel de propreté..."
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 bg-white"
                  />
                </div>
              </div>

              {/* ── BARRE DYNAMIQUE DE CALCUL EN TEMPS RÉEL (PRÉ-VALIDATION CLIENT) ── */}
              {(() => {
                const qteBrute = Number(mpEntreeForm.quantiteBruteReceptionneeKg) || 0;
                const isGratuit = mpEntreeMode === 'COLLECTEE' && collecteType === 'GRATUITE';
                const prixKg = isGratuit ? 0 : (Number(mpEntreeForm.prixUnitaireKg) || 250);
                const montantMatiere = qteBrute * prixKg;
                const fraisTransport = (mpEntreeMode === 'COLLECTEE' && mpEntreeForm.vehiculeType === 'VEHICULE_LOCATION') || mpEntreeForm.priseEnChargeTransport
                  ? Number(mpEntreeForm.coutTransportFCFA) || 0
                  : 0;
                const coutTotalAcquisition = montantMatiere + fraisTransport;
                const coutRevientUnitaireEstime = qteBrute > 0 ? Number((coutTotalAcquisition / qteBrute).toFixed(1)) : prixKg;

                return (
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-950 text-white space-y-3 shadow-xl border border-slate-800">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                      <div className="flex items-center gap-2">
                        <Scale className="w-4 h-4 text-amber-400" />
                        <span className="text-xs font-black uppercase tracking-wider text-slate-300">
                          Synthèse Financière Pré-Validation (Temps Réel)
                        </span>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        isGratuit 
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                          : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                      }`}>
                        {isGratuit ? '🎁 Débarras Gratuit (0 F matière)' : '💵 Matière Payante'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-medium">Poids Brut Pesé :</span>
                        <strong className="text-amber-300 text-sm font-black">{qteBrute.toLocaleString()} kg</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-medium">Montant Matière :</span>
                        <strong className="text-slate-100 text-sm font-black">
                          {isGratuit ? '0 FCFA' : `${montantMatiere.toLocaleString()} FCFA`}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-medium">Frais Transport/Loc :</span>
                        <strong className="text-slate-100 text-sm font-black">
                          {fraisTransport > 0 ? `+${fraisTransport.toLocaleString()} FCFA` : '0 FCFA'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-medium">Coût Revient Est. / kg :</span>
                        <strong className="text-emerald-400 text-sm font-black">~{coutRevientUnitaireEstime} FCFA/kg</strong>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-300">
                        Coût Total d'Acquisition Engagé :
                      </span>
                      <span className="text-base font-black text-emerald-400">
                        {coutTotalAcquisition.toLocaleString()} FCFA
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* RAPPEL SUR LE TRIAGE OBLIGATOIRE */}
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 font-medium flex items-start gap-2.5">
                <Scissors className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-amber-950">Statut initial : « En attente de triage »</strong>
                  <span>
                    Conformément au processus usine, ce lot n'intégrera pas le stock exploitable avant validation de la phase de tri (séparation conforme vs rebuts).
                  </span>
                </div>
              </div>

              {/* Boutons d'action */}
              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-end gap-2.5 z-20 mt-auto">
                <button
                  type="button"
                  onClick={() => setShowMpEntreeModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-lg transition-all active:scale-95 flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  Enregistrer l'Entrée Brute Quai
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 2 : VALIDATION DU TRIAGE (NB CLIENT STRICT)
          ══════════════════════════════════════════════════════════════════════ */}
      {showTriModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-xl w-full p-4 sm:p-7 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col animate-fadeIn">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-amber-500 text-slate-950 font-black shadow-md">
                  <Scissors className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Validation du Triage Physique Obligatoire</h3>
                  <p className="text-xs text-slate-500">Bon de Réception Quai : <strong className="font-mono text-slate-800">{showTriModal.numeroBon}</strong></p>
                </div>
              </div>
              <button 
                onClick={() => setShowTriModal(null)} 
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleValidateTri} className="mt-4 space-y-4">
              
              {/* Récapitulatif du lot réceptionné avec Localisation et Véhicule */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/60">
                  <span className="text-slate-500 font-medium">Source / Provenance :</span>
                  <strong className="text-slate-900 font-bold">{showTriModal.fournisseurNom}</strong>
                </div>

                {showTriModal.fournisseurAdresse && (
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/60">
                    <span className="text-slate-500 font-medium flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-red-500" />
                      Localisation :
                    </span>
                    <span className="text-slate-700 font-semibold">{showTriModal.fournisseurAdresse}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pb-1.5 border-b border-slate-200/60 text-[11px]">
                  <div>
                    <span className="text-slate-400 block font-medium">Chauffeur & Tél :</span>
                    <span className="font-bold text-slate-800">{showTriModal.chauffeurNom || 'Non renseigné'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">Matricule Véhicule :</span>
                    <span className="font-mono font-bold text-slate-900">{showTriModal.vehiculeImmatriculation || 'Non renseigné'}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-0.5">
                  <span className="text-slate-500 font-medium">Pesée Brute Quai (kg) :</span>
                  <strong className="text-amber-800 font-black text-sm">{showTriModal.quantiteBruteReceptionneeKg.toLocaleString()} kg</strong>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">Coût Total Engagé :</span>
                  <strong className="text-slate-900 font-black">
                    {showTriModal.coutTotalBrutFCFA ? `${showTriModal.coutTotalBrutFCFA.toLocaleString()} FCFA` : (showTriModal.estGratuitDebarras ? '0 FCFA (Gratuit)' : `${(showTriModal.quantiteBruteReceptionneeKg * (showTriModal.prixUnitaireKg || 250)).toLocaleString()} FCFA`)}
                  </strong>
                </div>
              </div>

              {/* Horodatage Réception & Validation du Tri */}
              <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-amber-50/60 border border-amber-200 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-amber-900 uppercase block mb-1">
                    Réception Quai Enregistrée
                  </span>
                  <div className="font-bold text-slate-800">
                    {showTriModal.date} à {showTriModal.heure || '10:00'}
                  </div>
                  <span className="text-[10px] text-amber-700 font-semibold block mt-0.5">
                    Pesée quai brute effectuée
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-amber-900 uppercase block mb-1">
                    Date & Heure de Validation du Tri
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={triForm.dateTri}
                      onChange={e => setTriForm({ ...triForm, dateTri: e.target.value })}
                      className="w-1/2 p-1.5 text-[11px] rounded-lg border border-slate-300 font-bold bg-white"
                      required
                    />
                    <input
                      type="time"
                      value={triForm.heureTri}
                      onChange={e => setTriForm({ ...triForm, heureTri: e.target.value })}
                      className="w-1/2 p-1.5 text-[11px] rounded-lg border border-slate-300 font-bold bg-white"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Raccourcis de Tri Rapide */}
              <div>
                <label className="block text-[11px] font-black text-slate-700 uppercase tracking-wider mb-1.5">
                  Raccourcis de Rendement de Tri :
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const c = Math.round(showTriModal.quantiteBruteReceptionneeKg * 0.95);
                      const r = showTriModal.quantiteBruteReceptionneeKg - c;
                      setTriForm({ ...triForm, quantiteConformeKg: c, quantiteRejeteeKg: r });
                    }}
                    className="p-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold transition-colors"
                  >
                    95% Conforme (5% Rejet)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const c = Math.round(showTriModal.quantiteBruteReceptionneeKg * 0.90);
                      const r = showTriModal.quantiteBruteReceptionneeKg - c;
                      setTriForm({ ...triForm, quantiteConformeKg: c, quantiteRejeteeKg: r });
                    }}
                    className="p-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold transition-colors"
                  >
                    90% Conforme (10% Rejet)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTriForm({ ...triForm, quantiteConformeKg: showTriModal.quantiteBruteReceptionneeKg, quantiteRejeteeKg: 0 });
                    }}
                    className="p-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-900 text-xs font-bold transition-colors"
                  >
                    100% Conforme (0 Rejet)
                  </button>
                </div>
              </div>

              {/* Saisie Pesée Conforme vs Rebut */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl bg-emerald-50/70 border-2 border-emerald-300">
                  <label className="block text-[11px] font-black text-emerald-950 mb-1">
                    Quantité Conforme (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={showTriModal.quantiteBruteReceptionneeKg}
                    value={triForm.quantiteConformeKg}
                    onChange={e => {
                      const c = Number(e.target.value);
                      const r = Math.max(0, showTriModal.quantiteBruteReceptionneeKg - c);
                      setTriForm({ ...triForm, quantiteConformeKg: c, quantiteRejeteeKg: r });
                    }}
                    className="w-full text-sm p-2 rounded-xl border border-emerald-400 bg-white font-black text-emerald-800"
                    required
                  />
                  <span className="text-[10px] text-emerald-700 font-bold block mt-1">
                    Admis en stock pulpeur net
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-rose-50/70 border-2 border-rose-300">
                  <label className="block text-[11px] font-black text-rose-950 mb-1">
                    Quantité Rejetée (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={showTriModal.quantiteBruteReceptionneeKg}
                    value={triForm.quantiteRejeteeKg}
                    onChange={e => {
                      const r = Number(e.target.value);
                      const c = Math.max(0, showTriModal.quantiteBruteReceptionneeKg - r);
                      setTriForm({ ...triForm, quantiteRejeteeKg: r, quantiteConformeKg: c });
                    }}
                    className="w-full text-sm p-2 rounded-xl border border-rose-400 bg-white font-black text-rose-800"
                    required
                  />
                  <span className="text-[10px] text-rose-700 font-bold block mt-1">
                    Mise en quarantaine / Rebut
                  </span>
                </div>
              </div>

              {/* Indicateurs dynamiques Rendement et Coût Réel */}
              {(() => {
                const conforme = Number(triForm.quantiteConformeKg) || 0;
                const total = showTriModal.quantiteBruteReceptionneeKg || 1;
                const rendement = Number(((conforme / total) * 100).toFixed(1));
                const coutTotal = showTriModal.coutTotalBrutFCFA || (total * (showTriModal.prixUnitaireKg || 250));
                const coutReelNet = conforme > 0 ? Number((coutTotal / conforme).toFixed(1)) : (showTriModal.prixUnitaireKg || 250);

                return (
                  <div className="p-3 rounded-xl bg-slate-900 text-white flex items-center justify-between text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">Rendement de Tri :</span>
                      <strong className={`text-base font-black ${rendement >= 90 ? 'text-emerald-400' : 'text-amber-400'}`}>
                        {rendement}% conforme
                      </strong>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block font-medium">Coût de Revient Réel Net :</span>
                      <strong className="text-base font-black text-amber-300">
                        ~{coutReelNet} FCFA / kg
                      </strong>
                    </div>
                  </div>
                );
              })()}

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Motif Détaillé de Déclassement / Rejet
                </label>
                <select
                  onChange={e => {
                    if (e.target.value) {
                      setTriForm({ ...triForm, motifRejet: e.target.value });
                    }
                  }}
                  className="w-full text-xs p-2 rounded-xl border border-slate-300 font-medium mb-1.5 bg-slate-50"
                >
                  <option value="">-- Choisir un motif standard ou saisir ci-dessous --</option>
                  <option value="Cartons souillés d'huiles et résidus plastiques">Cartons souillés d'huiles et résidus plastiques</option>
                  <option value="Présence de films plastiques et polystyrène">Présence de films plastiques et polystyrène</option>
                  <option value="Humidité anormale supérieure à 14% (Balles mouillées)">Humidité anormale supérieure à 14% (Balles mouillées)</option>
                  <option value="Agrafes métalliques, fils de fer et corps étrangers">Agrafes métalliques, fils de fer et corps étrangers</option>
                  <option value="Cartons cirés ou imperméabilisés inexploitables au pulpeur">Cartons cirés ou imperméabilisés inexploitables au pulpeur</option>
                  <option value="Moisissures, odeurs de décomposition et pourriture">Moisissures, odeurs de décomposition et pourriture</option>
                </select>
                <input
                  type="text"
                  value={triForm.motifRejet}
                  onChange={e => setTriForm({ ...triForm, motifRejet: e.target.value })}
                  placeholder="Ex: Cartons souillés, résidus plastiques ou agrafes métalliques..."
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Responsable du Triage Usine</label>
                <input
                  type="text"
                  value={triForm.responsableTri}
                  onChange={e => setTriForm({ ...triForm, responsableTri: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                  required
                />
              </div>

              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-between gap-2.5 z-20 mt-auto">
                <button
                  type="button"
                  onClick={() => exportReceptionPdf(showTriModal)}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs"
                  title="Imprimer le Bon de Réception Quai A4 avant validation"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-600" />
                  <span>Imprimer Bon Quai</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTriModal(null)}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-lg transition-all active:scale-95 flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    Valider le Tri & Intégrer au Stock Net
                  </button>
                </div>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 3 : SORTIE MATIÈRE PREMIÈRE VERS PRODUCTION (PULPEUR)
          CONFORME AU CIRCUIT DU SCHÉMA : EXPRESSION BESOIN + VALIDATION ASSISTANT + RÉCEPTION
          ══════════════════════════════════════════════════════════════════════ */}
      {showMpSortieModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-red-600 text-white font-black">
                  <Minus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Demande d'Expression de Besoin & Bon de Sortie</h3>
                  <p className="text-xs text-slate-500">Approvisionnement Production (Pages 2 & 4 du Schéma Directeur)</p>
                </div>
              </div>
              <button onClick={() => setShowMpSortieModal(false)} className="text-slate-400 hover:text-slate-600 p-2">✕</button>
            </div>

            {/* Directive Officielle */}
            <div className="mt-3 p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
              <span className="font-bold flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-red-800">
                <FileText className="w-3.5 h-3.5 text-red-600" />
                Procédure Réglementaire d'Approvisionnement :
              </span>
              <p className="text-[11px] leading-relaxed">
                Toute sortie doit faire l’objet d’une <strong>demande d’expression de besoin</strong> du Responsable de Production adressée à l’Assistant pour <strong>validation</strong>. Le bon de sortie atteste la <strong>réception physique</strong>.
              </p>
            </div>

            <form onSubmit={handleSaveMpSortie} className="mt-4 space-y-3.5">
              
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={mpSortieForm.date}
                    onChange={e => setMpSortieForm({ ...mpSortieForm, date: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Heure</label>
                  <input
                    type="time"
                    value={mpSortieForm.heure}
                    onChange={e => setMpSortieForm({ ...mpSortieForm, heure: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
              </div>

              {/* 1. Demandeur : Responsable Production */}
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider block">
                  1. Émetteur de l'Expression de Besoin :
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Responsable Production</label>
                    <input
                      type="text"
                      value={mpSortieForm.demandeurNom}
                      onChange={e => setMpSortieForm({ ...mpSortieForm, demandeurNom: e.target.value })}
                      placeholder="Ex: Amadou Bâ (Responsable Prod)"
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Poste / Rôle</label>
                    <input
                      type="text"
                      value={mpSortieForm.demandeurPoste}
                      onChange={e => setMpSortieForm({ ...mpSortieForm, demandeurPoste: e.target.value })}
                      placeholder="Ex: Responsable de Production"
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 font-medium"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Quantité Demandée (kg)</label>
                  <input
                    type="number"
                    min="1"
                    max={stockActuelCartonKg}
                    value={mpSortieForm.quantiteKg}
                    onChange={e => setMpSortieForm({ ...mpSortieForm, quantiteKg: Number(e.target.value) })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-black text-slate-900"
                    required
                  />
                  <span className="text-[10px] text-slate-500 block mt-0.5">
                    Dispo : {stockActuelCartonKg.toLocaleString()} kg exploitables
                  </span>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Shift de Production (Unique)</label>
                  <select
                    value={mpSortieForm.shift}
                    onChange={e => setMpSortieForm({ ...mpSortieForm, shift: e.target.value as ShiftType })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold bg-amber-50/50"
                  >
                    <option value="SHIFT_UNIQUE_JOURNEE">Shift Unique Journalier (08h00 – 17h00 • Pause 1h)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Destination / Ligne</label>
                  <input
                    type="text"
                    value={mpSortieForm.destinationLigne}
                    onChange={e => setMpSortieForm({ ...mpSortieForm, destinationLigne: e.target.value })}
                    placeholder="Ligne 1 - Hydrapulpeur Shuliy"
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Motif du Besoin</label>
                  <input
                    type="text"
                    value={mpSortieForm.motifSortie}
                    onChange={e => setMpSortieForm({ ...mpSortieForm, motifSortie: e.target.value })}
                    placeholder="Alimentation pulpeur fabrication alvéoles"
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                    required
                  />
                </div>
              </div>

              {/* 2. Validation : Assistant Magasinier */}
              <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-2">
                <span className="text-[10px] font-black text-blue-800 uppercase tracking-wider block">
                  2. Validation & Autorisation par l'Assistant :
                </span>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Assistant Magasinier (Validateur du Déstockage)</label>
                  <input
                    type="text"
                    value={mpSortieForm.magasinierNom}
                    onChange={e => setMpSortieForm({ ...mpSortieForm, magasinierNom: e.target.value })}
                    placeholder="Ex: Modou Faye (Assistant Magasinier)"
                    className="w-full text-xs p-2 rounded-xl border border-blue-300 font-bold bg-white"
                    required
                  />
                </div>

                <div className="flex items-center gap-2 pt-1 text-xs text-blue-950 font-bold">
                  <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Attestation de réception physique par le Responsable de Production incluse</span>
                </div>
              </div>

              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-end gap-2 z-20 mt-auto">
                <button
                  type="button"
                  onClick={() => setShowMpSortieModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs shadow-md flex items-center gap-1.5 transition-all active:scale-95"
                >
                  <Printer className="w-4 h-4" />
                  Valider & Générer Bon de Sortie PDF
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 4 : ENTRÉE ACHAT ADDITIF CHIMIQUE
          ══════════════════════════════════════════════════════════════════════ */}
      {showAdditifEntreeModal && currentAdditif && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-600 text-white font-black">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Entrée Achat Additif Chimique</h3>
                  <p className="text-xs text-slate-500">{ADDITIF_LABEL[currentAdditif.id] || currentAdditif.nom}</p>
                </div>
              </div>
              <button onClick={() => setShowAdditifEntreeModal(false)} className="text-slate-400 p-2">✕</button>
            </div>

            <form onSubmit={handleSaveAdditifEntree} className="mt-4 space-y-4">
              {/* Sélecteur d'additif dans le modal */}
              <div>
                <label className="block text-[11px] font-black text-indigo-700 uppercase tracking-wider mb-1">Additif à réceptionner</label>
                <select
                  value={selectedAdditifId}
                  onChange={e => setSelectedAdditifId(e.target.value)}
                  className="w-full text-xs font-black text-slate-900 bg-indigo-50 border-2 border-indigo-300 rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer"
                >
                  {listeAdditifs.map(a => (
                    <option key={a.id} value={a.id}>
                      {ADDITIF_LABEL[a.id] || a.nom} — Stock actuel : {a.stockActuel} {a.uniteMesure || a.unite}
                    </option>
                  ))}
                </select>
              </div>
              
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Fournisseur</label>
                  <input
                    type="text"
                    value={additifEntreeForm.fournisseurNom}
                    onChange={e => setAdditifEntreeForm({ ...additifEntreeForm, fournisseurNom: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Pays de Provenance</label>
                  <input
                    type="text"
                    value={additifEntreeForm.paysProvenance}
                    onChange={e => setAdditifEntreeForm({ ...additifEntreeForm, paysProvenance: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Quantité ({currentAdditif.uniteMesure})</label>
                  <input
                    type="number"
                    min="1"
                    value={additifEntreeForm.quantite}
                    onChange={e => setAdditifEntreeForm({ ...additifEntreeForm, quantite: Number(e.target.value) })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-black text-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Prix Unitaire (FCFA)</label>
                  <input
                    type="number"
                    min="1"
                    value={additifEntreeForm.prixUnitaireFCFA}
                    onChange={e => setAdditifEntreeForm({ ...additifEntreeForm, prixUnitaireFCFA: Number(e.target.value) })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Transport (FCFA)</label>
                  <input
                    type="number"
                    value={additifEntreeForm.fraisTransportFCFA}
                    onChange={e => setAdditifEntreeForm({ ...additifEntreeForm, fraisTransportFCFA: Number(e.target.value) })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">N° Lot Fabricant</label>
                  <input
                    type="text"
                    value={additifEntreeForm.lotFabricant}
                    onChange={e => setAdditifEntreeForm({ ...additifEntreeForm, lotFabricant: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Certificat Analyse / N° Facture</label>
                  <input
                    type="text"
                    value={additifEntreeForm.referenceFactureBL}
                    onChange={e => setAdditifEntreeForm({ ...additifEntreeForm, referenceFactureBL: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-end gap-2 z-20 mt-auto">
                <button
                  type="button"
                  onClick={() => setShowAdditifEntreeModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs shadow-md"
                >
                  Enregistrer l'Entrée Additif
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 5 : SORTIE ADDITIF CHIMIQUE VERS PRODUCTION
          CONFORME AU SCHÉMA (PAGES 2 & 4 : MÊME RÈGLE DE SORTIE AVEC 2 SIGNATURES)
          ══════════════════════════════════════════════════════════════════════ */}
      {showAdditifSortieModal && currentAdditif && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-amber-600 text-white font-black">
                  <Minus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Demande d'Expression des Besoins & Bon de Sortie Additif</h3>
                  <p className="text-xs text-slate-500">{ADDITIF_LABEL[currentAdditif.id] || currentAdditif.nom} (Expression des Besoins Additifs Cuve Homogénéisation)</p>
                </div>
              </div>
              <button onClick={() => setShowAdditifSortieModal(false)} className="text-slate-400 hover:text-slate-600 p-2">✕</button>
            </div>

            {/* Sélecteur d'additif dans le modal Sortie */}
            <div className="mt-4">
              <label className="block text-[11px] font-black text-amber-700 uppercase tracking-wider mb-1">Additif à doser / sortir</label>
              <select
                value={selectedAdditifId}
                onChange={e => setSelectedAdditifId(e.target.value)}
                className="w-full text-xs font-black text-slate-900 bg-amber-50 border-2 border-amber-300 rounded-xl p-2.5 focus:ring-2 focus:ring-amber-500 outline-none cursor-pointer"
              >
                {listeAdditifs.map(a => (
                  <option key={a.id} value={a.id}>
                    {ADDITIF_LABEL[a.id] || a.nom} — Dispo : {a.stockActuel} {a.uniteMesure || a.unite}
                  </option>
                ))}
              </select>
            </div>

            {/* Directive Officielle */}
            <div className="mt-3 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
              <span className="font-bold flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-amber-800">
                <FileText className="w-3.5 h-3.5 text-amber-600" />
                Directive Schéma (Page 4) :
              </span>
              <p className="text-[11px] leading-relaxed">
                Même règle pour la sortie de stock des additifs : Expression de besoin du Responsable Prod adressée à l'Assistant pour validation + attestation de réception.
              </p>
            </div>

            <form onSubmit={handleSaveAdditifSortie} className="mt-4 space-y-3.5">
              
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={additifSortieForm.date}
                    onChange={e => setAdditifSortieForm({ ...additifSortieForm, date: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Heure</label>
                  <input
                    type="time"
                    value={additifSortieForm.heure}
                    onChange={e => setAdditifSortieForm({ ...additifSortieForm, heure: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
              </div>

              {/* 1. Demandeur : Responsable Production */}
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider block">
                  1. Émetteur de l'Expression de Besoin :
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Responsable Production</label>
                    <input
                      type="text"
                      value={additifSortieForm.demandeurNom}
                      onChange={e => setAdditifSortieForm({ ...additifSortieForm, demandeurNom: e.target.value })}
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Poste / Rôle</label>
                    <input
                      type="text"
                      value={additifSortieForm.demandeurPoste}
                      onChange={e => setAdditifSortieForm({ ...additifSortieForm, demandeurPoste: e.target.value })}
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 font-medium"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Quantité Demandée ({currentAdditif.uniteMesure})
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={currentAdditif.stockActuel}
                    value={additifSortieForm.quantite}
                    onChange={e => setAdditifSortieForm({ ...additifSortieForm, quantite: Number(e.target.value) })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-black text-slate-900"
                    required
                  />
                  <span className="text-[10px] text-slate-500 block mt-0.5">
                    Stock dispo : {currentAdditif.stockActuel} {currentAdditif.uniteMesure}
                  </span>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Shift de Production (Unique)</label>
                  <select
                    value={additifSortieForm.shift}
                    onChange={e => setAdditifSortieForm({ ...additifSortieForm, shift: e.target.value as ShiftType })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-bold bg-amber-50/50"
                  >
                    <option value="SHIFT_UNIQUE_JOURNEE">Shift Unique Journalier (08h00 – 17h00 • Pause 1h)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Destination du Produit</label>
                  <input
                    type="text"
                    value={additifSortieForm.destination}
                    onChange={e => setAdditifSortieForm({ ...additifSortieForm, destination: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Motif de l'Expression de Besoin</label>
                  <input
                    type="text"
                    value={additifSortieForm.motifSortie}
                    onChange={e => setAdditifSortieForm({ ...additifSortieForm, motifSortie: e.target.value })}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-medium"
                    required
                  />
                </div>
              </div>

              {/* 2. Validation : Assistant Magasinier */}
              <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2">
                <span className="text-[10px] font-black text-amber-900 uppercase tracking-wider block">
                  2. Validation & Autorisation par l'Assistant :
                </span>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Assistant Magasinier (Validateur du Déstockage)</label>
                  <input
                    type="text"
                    value={additifSortieForm.magasinierNom}
                    onChange={e => setAdditifSortieForm({ ...additifSortieForm, magasinierNom: e.target.value })}
                    placeholder="Ex: Modou Faye (Assistant Magasinier)"
                    className="w-full text-xs p-2 rounded-xl border border-amber-300 font-bold bg-white"
                    required
                  />
                </div>

                <div className="flex items-center gap-2 pt-1 text-xs text-amber-950 font-bold">
                  <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Attestation de réception physique par le Responsable de Production incluse</span>
                </div>
              </div>

              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-end gap-2 z-20 mt-auto">
                <button
                  type="button"
                  onClick={() => setShowAdditifSortieModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shadow-md flex items-center gap-1.5 transition-all active:scale-95"
                >
                  <Printer className="w-4 h-4" />
                  Valider & Générer Bon de Sortie PDF
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 6 : MODIFICATION DU PRIX UNITAIRE ADDITIF (SAISIE MANUELLE)
          ══════════════════════════════════════════════════════════════════════ */}
      {editingPriceAdditif && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-indigo-50 text-indigo-600 font-black">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">Ajuster le Coût Unitaire</h3>
                  <p className="text-xs text-slate-500">{editingPriceAdditif.nom}</p>
                </div>
              </div>
              <button onClick={() => setEditingPriceAdditif(null)} className="text-slate-400 p-2">✕</button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await db.rawMaterials.update(editingPriceAdditif.id, {
                  coutMoyenAchatFCFA: Number(newPriceValue)
                });
                await db.auditLogs.add({
                  id: `audit-price-${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  userNom: 'Direction Usine',
                  userRole: 'RESPONSABLE_STOCK',
                  action: 'MODIFICATION_PRIX_ADDITIF',
                  entite: 'STOCK_ADDITIFS',
                  description: `Mise à jour manuelle du coût unitaire de ${editingPriceAdditif.nom} à ${newPriceValue} FCFA / ${editingPriceAdditif.uniteMesure || 'kg'}. Motif : ${motifPriceChange || 'Ajustement coût officiel'}`
                });
                setEditingPriceAdditif(null);
              }}
              className="mt-4 space-y-4"
            >
              <div className="p-3 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900">
                <strong>Saisie manuelle :</strong> Vous pouvez renseigner et ajuster le coût unitaire dès que les coûts officiels sont disponibles. La valeur du stock sera mise à jour automatiquement.
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nouveau Coût Unitaire (FCFA / {editingPriceAdditif.uniteMesure || editingPriceAdditif.unite || 'Kg'}) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={newPriceValue}
                  onChange={e => setNewPriceValue(Number(e.target.value))}
                  className="w-full text-sm font-black p-2.5 rounded-xl border border-indigo-300 focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Motif / Référence de la facture
                </label>
                <input
                  type="text"
                  value={motifPriceChange}
                  onChange={e => setMotifPriceChange(e.target.value)}
                  placeholder="Ex: Facture définitive fournisseur reçue"
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                />
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Stock pré-commandé / actuel :</span>
                  <strong className="text-slate-900">{editingPriceAdditif.stockActuel} {editingPriceAdditif.uniteMesure || editingPriceAdditif.unite || 'Kg'}</strong>
                </div>
                <div className="flex justify-between py-1 border-t border-slate-100 mt-1 pt-1">
                  <span className="text-slate-500">Nouvelle valeur en stock :</span>
                  <strong className="text-emerald-700 font-black">{((editingPriceAdditif.stockActuel) * (newPriceValue || 0)).toLocaleString()} FCFA</strong>
                </div>
              </div>

              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-end gap-2 z-20 mt-auto">
                <button
                  type="button"
                  onClick={() => setEditingPriceAdditif(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs shadow-md"
                >
                  Valider le Prix Officiel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 7 : CRÉATION / MODIFICATION D'UNE MATIÈRE ADDITIF (INTRANT)
          ══════════════════════════════════════════════════════════════════════ */}
      {showManageAdditifModal && (
        <div className="fixed inset-0 z-[260] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <span className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600">
                  <Sparkles className="w-5 h-5 text-indigo-600" />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {manageAdditifMode === 'CREER' ? 'Ajouter une Nouvelle Matière Additif' : 'Modifier la Matière Additif'}
                  </h3>
                  <p className="text-xs text-slate-500">Configuration du stock de sécurité et coût unitaire</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowManageAdditifModal(false)}
                className="text-slate-400 hover:text-slate-600 p-2 text-base font-bold"
              >
                ✕
              </button>
            </div>

            {/* Sélecteur de Mode : Créer ou Modifier */}
            <div className="flex gap-2 mt-4 p-1 bg-slate-100 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setManageAdditifMode('CREER');
                  setManageAdditifForm({
                    id: `mp-custom-${Date.now()}`,
                    reference: `MP-ADD-${Math.floor(100 + Math.random() * 900)}`,
                    nom: '',
                    categorie: 'LIANT_ADJUVANT',
                    unite: 'Kg',
                    seuilSecurite: 50,
                    coutMoyenAchatFCFA: 1000,
                    stockActuel: 0
                  });
                }}
                className={`flex-1 py-2 text-xs font-black rounded-xl transition-all ${
                  manageAdditifMode === 'CREER' ? 'bg-white text-indigo-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                + Créer un Nouvel Additif
              </button>
              <button
                type="button"
                onClick={() => {
                  setManageAdditifMode('MODIFIER');
                  if (currentAdditif) {
                    setManageAdditifForm({
                      id: currentAdditif.id,
                      reference: currentAdditif.reference,
                      nom: currentAdditif.nom,
                      categorie: currentAdditif.categorie || 'LIANT_ADJUVANT',
                      unite: currentAdditif.uniteMesure || currentAdditif.unite || 'Kg',
                      seuilSecurite: currentAdditif.seuilSecurite || 100,
                      coutMoyenAchatFCFA: currentAdditif.coutMoyenAchatFCFA || 650,
                      stockActuel: currentAdditif.stockActuel || 0
                    });
                  }
                }}
                className={`flex-1 py-2 text-xs font-black rounded-xl transition-all ${
                  manageAdditifMode === 'MODIFIER' ? 'bg-white text-indigo-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ✏️ Modifier un Additif Existant
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  if (manageAdditifMode === 'CREER') {
                    await db.rawMaterials.add({
                      id: manageAdditifForm.id || `mp-add-${Date.now()}`,
                      reference: manageAdditifForm.reference.toUpperCase(),
                      nom: manageAdditifForm.nom,
                      categorie: manageAdditifForm.categorie as any,
                      estIntrant: true,
                      unite: manageAdditifForm.unite as any,
                      uniteMesure: manageAdditifForm.unite,
                      stockActuel: Number(manageAdditifForm.stockActuel) || 0,
                      seuilSecurite: Number(manageAdditifForm.seuilSecurite) || 50,
                      coutMoyenAchatFCFA: Number(manageAdditifForm.coutMoyenAchatFCFA) || 0,
                      emplacementStock: 'Magasin Central Intrants Chimiques'
                    });

                    await db.auditLogs.add({
                      id: `audit-add-mp-${Date.now()}`,
                      timestamp: new Date().toISOString(),
                      userNom: 'Direction Usine',
                      userRole: 'RESPONSABLE_STOCK',
                      action: 'CREATION_ADDITIF',
                      entite: 'STOCK_ADDITIFS',
                      description: `Création du nouvel additif chimique : ${manageAdditifForm.nom} (${manageAdditifForm.reference}). Seuil sécurité: ${manageAdditifForm.seuilSecurite} ${manageAdditifForm.unite}, PMP: ${manageAdditifForm.coutMoyenAchatFCFA} FCFA.`
                    });
                  } else {
                    await db.rawMaterials.update(manageAdditifForm.id, {
                      nom: manageAdditifForm.nom,
                      categorie: manageAdditifForm.categorie as any,
                      unite: manageAdditifForm.unite,
                      uniteMesure: manageAdditifForm.unite,
                      seuilSecurite: Number(manageAdditifForm.seuilSecurite),
                      coutMoyenAchatFCFA: Number(manageAdditifForm.coutMoyenAchatFCFA)
                    });

                    await db.auditLogs.add({
                      id: `audit-mod-mp-${Date.now()}`,
                      timestamp: new Date().toISOString(),
                      userNom: 'Direction Usine',
                      userRole: 'RESPONSABLE_STOCK',
                      action: 'MODIFICATION_PARAMETRES_ADDITIF',
                      entite: 'STOCK_ADDITIFS',
                      description: `Mise à jour des paramètres de l'additif ${manageAdditifForm.nom} : Seuil sécurité = ${manageAdditifForm.seuilSecurite} ${manageAdditifForm.unite}, Coût = ${manageAdditifForm.coutMoyenAchatFCFA} FCFA.`
                    });
                  }

                  setShowManageAdditifModal(false);
                } catch (err: any) {
                  alert("Erreur lors de l'enregistrement de l'additif : " + err?.message);
                }
              }}
              className="mt-4 space-y-3.5"
            >
              {manageAdditifMode === 'MODIFIER' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Choisir l'additif à modifier *
                  </label>
                  <select
                    value={manageAdditifForm.id}
                    onChange={(e) => {
                      const found = listeAdditifs.find(a => a.id === e.target.value);
                      if (found) {
                        setManageAdditifForm({
                          id: found.id,
                          reference: found.reference,
                          nom: found.nom,
                          categorie: found.categorie || 'LIANT_ADJUVANT',
                          unite: found.uniteMesure || found.unite || 'Kg',
                          seuilSecurite: found.seuilSecurite || 100,
                          coutMoyenAchatFCFA: found.coutMoyenAchatFCFA || 650,
                          stockActuel: found.stockActuel || 0
                        });
                      }
                    }}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    {listeAdditifs.map(a => (
                      <option key={a.id} value={a.id}>{a.nom} ({a.reference})</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Référence Code *
                  </label>
                  <input
                    type="text"
                    value={manageAdditifForm.reference}
                    onChange={e => setManageAdditifForm({ ...manageAdditifForm, reference: e.target.value })}
                    placeholder="Ex: MP-AKD-03"
                    className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Unité de Mesure *
                  </label>
                  <select
                    value={manageAdditifForm.unite}
                    onChange={e => setManageAdditifForm({ ...manageAdditifForm, unite: e.target.value })}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="Kg">Kilogrammes (Kg)</option>
                    <option value="Litre">Litres (L)</option>
                    <option value="m³">Mètres cubes (m³)</option>
                    <option value="Bidon">Bidons 25L</option>
                    <option value="Sac">Sacs 25kg</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nom Complet de la Matière Additif *
                </label>
                <input
                  type="text"
                  value={manageAdditifForm.nom}
                  onChange={e => setManageAdditifForm({ ...manageAdditifForm, nom: e.target.value })}
                  placeholder="Ex: Sulfate d'Aluminium / Polymère Fixateur"
                  className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Seuil d'Alerte Minimum ({manageAdditifForm.unite}) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={manageAdditifForm.seuilSecurite}
                    onChange={e => setManageAdditifForm({ ...manageAdditifForm, seuilSecurite: Number(e.target.value) })}
                    className="w-full text-xs font-black p-2.5 rounded-xl border border-amber-300 focus:ring-2 focus:ring-amber-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Coût Moyen Achat (FCFA / {manageAdditifForm.unite}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={manageAdditifForm.coutMoyenAchatFCFA}
                    onChange={e => setManageAdditifForm({ ...manageAdditifForm, coutMoyenAchatFCFA: Number(e.target.value) })}
                    className="w-full text-xs font-black p-2.5 rounded-xl border border-indigo-300 focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
              </div>

              {manageAdditifMode === 'CREER' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Stock Initial en Magasin ({manageAdditifForm.unite})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={manageAdditifForm.stockActuel}
                    onChange={e => setManageAdditifForm({ ...manageAdditifForm, stockActuel: Number(e.target.value) })}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                  />
                </div>
              )}

              <div className="sticky bottom-0 bg-white pt-3 border-t border-slate-100 flex items-center justify-end gap-2 mt-auto">
                <button
                  type="button"
                  onClick={() => setShowManageAdditifModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs shadow-md flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{manageAdditifMode === 'CREER' ? 'Créer l’Additif' : 'Enregistrer les Modifications'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODALE ENREGISTREMENT CYCLE RECYCLAGE EAU DE PROCÉDÉ (CIRCUIT FERMÉ) ── */}
      {showWaterRecyclingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl shadow-2xl border border-cyan-200 max-w-2xl w-full max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="bg-gradient-to-r from-cyan-600 to-blue-700 text-white p-5 rounded-t-3xl flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
                  <Droplets className="w-6 h-6 text-cyan-200 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-base font-black tracking-tight">Cycle Recyclage Eau de Procédé</h3>
                  <p className="text-xs text-cyan-100 font-medium">Circuit Fermé Alvéoles • Récupération & Réutilisation pour cycle suivant</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWaterRecyclingModal(false)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSaveWaterRecycling} className="p-6 space-y-5">
              {/* Informations Générales */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Date du Cycle *</label>
                  <input
                    type="date"
                    value={waterForm.date}
                    onChange={e => setWaterForm({ ...waterForm, date: e.target.value })}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Heure de Mesure *</label>
                  <input
                    type="time"
                    value={waterForm.heure}
                    onChange={e => setWaterForm({ ...waterForm, heure: e.target.value })}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                    required
                  />
                </div>
              </div>

              {/* Responsable & Shift Unique */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Responsable Opérationnel</label>
                  <input
                    type="text"
                    value={waterForm.responsableNom}
                    readOnly
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Régime de Shift Usine</label>
                  <input
                    type="text"
                    value="⭐ Shift Unique Journalier (08h00 - 17h00 • Pause 1h)"
                    readOnly
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-800 cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Volumes Eau */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div>
                  <label className="block text-xs font-black text-slate-800 mb-1">
                    Volume Initial Injecté au Pulpage (m³) *
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      value={waterForm.volumeInitialInjecteM3}
                      onChange={e => setWaterForm({ ...waterForm, volumeInitialInjecteM3: Number(e.target.value) })}
                      className="w-full text-sm font-black p-2.5 pl-3 pr-10 rounded-xl border-2 border-blue-400 focus:ring-2 focus:ring-blue-500"
                      required
                    />
                    <span className="absolute right-3 top-2.5 text-xs font-bold text-slate-400">m³</span>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">Eau totale mélangée à la pâte papier (ex: 100 m³)</p>
                </div>

                <div>
                  <label className="block text-xs font-black text-cyan-900 mb-1">
                    Volume d'Eau Récupéré / Recyclé (m³) *
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max={waterForm.volumeInitialInjecteM3 || 500}
                      value={waterForm.volumeRecupereM3}
                      onChange={e => setWaterForm({ ...waterForm, volumeRecupereM3: Number(e.target.value) })}
                      className="w-full text-sm font-black p-2.5 pl-3 pr-10 rounded-xl border-2 border-cyan-500 focus:ring-2 focus:ring-cyan-500 bg-cyan-50/50"
                      required
                    />
                    <span className="absolute right-3 top-2.5 text-xs font-bold text-cyan-600">m³</span>
                  </div>
                  <p className="text-[10px] text-cyan-700 mt-1">Eau aspirée sous vide & pressage, retour bâche</p>
                </div>
              </div>

              {/* Télémétrie Dynamique Calculée en direct */}
              {(() => {
                const volInj = Number(waterForm.volumeInitialInjecteM3) || 0;
                const volRec = Number(waterForm.volumeRecupereM3) || 0;
                const volPerte = Math.max(0, volInj - volRec);
                const volAppoint = volPerte;
                const txRecyclage = volInj > 0 ? Math.round((volRec / volInj) * 1000) / 10 : 0;

                return (
                  <div className="bg-gradient-to-br from-cyan-950 to-blue-950 text-white p-4 rounded-2xl border border-cyan-700/50 space-y-3">
                    <div className="flex items-center justify-between border-b border-cyan-800/60 pb-2">
                      <span className="text-xs font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                        <Activity className="w-4 h-4 text-cyan-400 animate-spin" />
                        Bilan Calculé en Circuit Fermé
                      </span>
                      <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
                        Taux Recyclage: {txRecyclage}%
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="bg-white/10 p-2.5 rounded-xl backdrop-blur-sm">
                        <div className="text-[10px] text-cyan-200 uppercase font-semibold">Réutilisé pour cycle suivant</div>
                        <div className="text-base font-black text-cyan-300">{volRec.toLocaleString()} m³</div>
                        <div className="text-[9px] text-slate-300">En bâche de reprise</div>
                      </div>
                      <div className="bg-white/10 p-2.5 rounded-xl backdrop-blur-sm">
                        <div className="text-[10px] text-amber-200 uppercase font-semibold">Évaporé au Séchage</div>
                        <div className="text-base font-black text-amber-300">{volPerte.toLocaleString()} m³</div>
                        <div className="text-[9px] text-slate-300">Eau retenue dans alvéoles</div>
                      </div>
                      <div className="bg-emerald-500/20 p-2.5 rounded-xl border border-emerald-400/40">
                        <div className="text-[10px] text-emerald-200 uppercase font-semibold">Appoint à Augmenter</div>
                        <div className="text-base font-black text-emerald-300">+{volAppoint.toLocaleString()} m³</div>
                        <div className="text-[9px] text-emerald-100">À rajouter avant prochain run</div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Observations */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Observations Procédé & Qualité Eau
                </label>
                <textarea
                  rows={2}
                  value={waterForm.observations}
                  onChange={e => setWaterForm({ ...waterForm, observations: e.target.value })}
                  placeholder="Ex: Eau de reprise clarifiée sans particules, prête pour réinjection immédiate dans le pulpeur..."
                  className="w-full text-xs font-medium p-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              {/* Actions */}
              <div className="sticky bottom-0 bg-white pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowWaterRecyclingModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs hover:bg-slate-200 transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs shadow-md shadow-cyan-600/30 flex items-center gap-1.5 transition-all"
                >
                  <Check className="w-4 h-4" />
                  <span>Valider et Enregistrer le Cycle de Recyclage</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de confirmation d'impression — Réception Matière Première / Certificat de Tri */}
      <PrintConfirmModal
        isOpen={!!pendingPrintReception}
        title={pendingPrintReception?.statutTri === 'TRI_EFFECTUE' ? "Certificat de Tri & Conformité Qualité Validé" : "Réception Quai Enregistrée (Avant Triage)"}
        subtitle={pendingPrintReception?.statutTri === 'TRI_EFFECTUE' ? "Le triage a été validé avec succès. La matière conforme est officiellement admise au pulpeur." : "La pesée brute sur quai a été enregistrée sous réserve de tri obligatoire (CDC 6.2)."}
        reference={pendingPrintReception?.numeroBon}
        dateHeure={pendingPrintReception ? `${pendingPrintReception.date} à ${pendingPrintReception.heure || '—'}` : undefined}
        details={pendingPrintReception ? (pendingPrintReception.statutTri === 'TRI_EFFECTUE'
          ? `Tri validé : ${pendingPrintReception.quantiteExploitableKg?.toLocaleString()} kg conformes (${pendingPrintReception.rendementTriPourcent}% rdt) • Rebuts : ${pendingPrintReception.quantiteRejeteeKg?.toLocaleString()} kg`
          : `${pendingPrintReception.quantiteBruteReceptionneeKg?.toLocaleString()} kg pesés sur quai — ${pendingPrintReception.modeApprovisionnement === 'FOURNISSEUR_LIVRAISON' ? 'Livraison Fournisseur' : 'Collecte Usine'}`) : undefined}
        onPrint={() => pendingPrintReception && exportReceptionPdf(pendingPrintReception)}
        onClose={() => setPendingPrintReception(null)}
        printButtonText={pendingPrintReception?.statutTri === 'TRI_EFFECTUE' ? "Imprimer le Certificat de Tri A4" : "Imprimer le Bon de Réception Quai A4"}
      />

      {/* Modal de confirmation d'impression — Achat Additif */}
      <PrintConfirmModal
        isOpen={!!pendingPrintAdditif}
        title="Entrée Additif Enregistrée"
        subtitle="Le mouvement d'achat d'additif chimique a été enregistré."
        reference={pendingPrintAdditif?.numeroMouvement}
        dateHeure={pendingPrintAdditif ? `${pendingPrintAdditif.date} à ${pendingPrintAdditif.heure || '—'}` : undefined}
        details={pendingPrintAdditif ? `${pendingPrintAdditif.quantite} ${pendingPrintAdditif.unite} de ${pendingPrintAdditif.intrantNom} — ${pendingPrintAdditif.fournisseurNom || 'Fournisseur'}` : undefined}
        onPrint={() => pendingPrintAdditif && exportIntrantStockMovementPdf(pendingPrintAdditif, '#4F46E5')}
        onClose={() => setPendingPrintAdditif(null)}
        printButtonText="Imprimer la Fiche A4 Entrée Additif"
      />

      {/* Modal de confirmation d'impression — Demande / Bon de Sortie */}
      <PrintConfirmModal
        isOpen={!!pendingPrintSortie}
        title="Demande & Bon de Sortie Enregistré"
        subtitle="L'expression de besoin et la sortie de stock ont été enregistrées avec succès."
        reference={pendingPrintSortie?.numeroDemande}
        dateHeure={pendingPrintSortie ? `${pendingPrintSortie.date} à ${pendingPrintSortie.heure || '—'}` : undefined}
        details={pendingPrintSortie ? `${pendingPrintSortie.quantiteKgDemandee} kg/unités de ${pendingPrintSortie.mpNom} pour ${pendingPrintSortie.ligneProduction || 'Production'}` : undefined}
        onPrint={() => {
          if (!pendingPrintSortie) return;
          exportBonSortieProductionPdf({
            numeroDemande: pendingPrintSortie.numeroDemande,
            date: pendingPrintSortie.date,
            heure: pendingPrintSortie.heure,
            mpNom: pendingPrintSortie.mpNom,
            quantite: pendingPrintSortie.quantiteKgDemandee,
            unite: 'Kg',
            shift: pendingPrintSortie.shift,
            ligneProduction: pendingPrintSortie.ligneProduction,
            demandeurNom: pendingPrintSortie.demandeurNom,
            demandeurPoste: 'Responsable de Production',
            motifBesoins: pendingPrintSortie.motifBesoins,
            autorisePar: pendingPrintSortie.autorisePar || 'Modou Faye (Magasin)',
            dateAutorisation: pendingPrintSortie.dateAutorisation || pendingPrintSortie.date,
            heureAutorisation: pendingPrintSortie.heureAutorisation,
            dateReception: pendingPrintSortie.dateReception || pendingPrintSortie.date,
            heureReception: pendingPrintSortie.heureReception || pendingPrintSortie.heureAutorisation || pendingPrintSortie.heure,
            receptionnePar: pendingPrintSortie.receptionnePar || pendingPrintSortie.demandeurNom,
            statut: pendingPrintSortie.statut
          });
        }}
        onClose={() => setPendingPrintSortie(null)}
        printButtonText="Imprimer le Bon de Sortie A4"
      />

    </div>
  );
};
