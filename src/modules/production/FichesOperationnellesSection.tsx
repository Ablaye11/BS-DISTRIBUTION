import React, { useState, useMemo, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { 
  DailyOperationalSheetRecord, DailyFicheType, ShiftType, 
  MachineIncidentRecord, IncidentNatureType, User, MaterialExitRequest
} from '../../types';
import { exportFicheOperationnellePdf } from '../../services/pdfExport';
import { isBlockingProductionAlert } from '../../utils/productionAlerts';
import { 
  FileText, CheckCircle2, AlertCircle, Plus, Printer, 
  Trash2, Eye, ShieldCheck, ChevronRight, Layers, Droplets, 
  Settings, Flame, Package, Sparkles, Check, Clock, User as UserIcon,
  AlertTriangle, Wrench, Lock, ArrowRight, ShieldAlert,
  FlameKindling, CheckCheck, Info, RefreshCw, Activity, Boxes
} from 'lucide-react';

interface FichesOperationnellesSectionProps {
  currentUser?: User | null;
  requestedFicheType?: DailyFicheType | null;
  onConsumedRequestedFiche?: () => void;
  onStartNewCycle?: (eauRestanteLitres: number) => void;
  activeCycle?: number;
}

export const FichesOperationnellesSection: React.FC<FichesOperationnellesSectionProps> = ({
  currentUser,
  requestedFicheType,
  onConsumedRequestedFiche,
  onStartNewCycle,
  activeCycle = 1
}) => {
  // Assistante + Directeur d'Usine + Super Admin peuvent approuver la suite opérationnelle (fiches 1 à 9)
  const isAssistante =
    currentUser?.role === 'ASSISTANTE' ||
    currentUser?.role === 'DIRECTEUR_USINE' ||
    currentUser?.role === 'SUPER_ADMIN';
  const isMagasinier = currentUser?.role === 'MAGASINIER' || currentUser?.role === 'RESPONSABLE_STOCK';
  const isChefProd = currentUser?.role === 'RESPONSABLE_PRODUCTION';
  const isAuditeur = currentUser?.role === 'CONTROLEUR_AUDITEUR';
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const currentTimeStr = useMemo(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }, []);

  const allFiches = useLiveQuery(() => db.dailyOperationalSheets.orderBy('date').reverse().toArray()) || [];
  const allIncidents = useLiveQuery(() => db.machineIncidents.orderBy('date').reverse().toArray()) || [];
  const allMaterialExitRequests = useLiveQuery(() => db.materialExitRequests.toArray()) || [];
  const allNotifications = useLiveQuery(() => db.notifications.toArray()) || [];
  const alertesBloquantes = useMemo(
    () => allNotifications.filter(isBlockingProductionAlert),
    [allNotifications]
  );

  const [selectedDateFilter, setSelectedDateFilter] = useState<string>(todayStr);
  const [selectedFicheType, setSelectedFicheType] = useState<DailyFicheType>('FICHE_2_PULPAGE');
  const [searchTerm, setSearchTerm] = useState('');
  const [previewFiche, setPreviewFiche] = useState<DailyOperationalSheetRecord | null>(null);

  useEffect(() => {
    if (requestedFicheType) {
      setSelectedFicheType(requestedFicheType);
      onConsumedRequestedFiche?.();
    }
  }, [requestedFicheType, onConsumedRequestedFiche]);

  // Configuration des 9 étapes séquentielles EXACTES du cahier client (après validation de l'Expression des Besoins Partie 2)
  const fichesConfig: Record<string, {
    titre: string;
    titreCourt: string;
    num: string; 
    stepIndex: number;
    icone: React.FC<any>; 
    description: string;
    equipementParDefaut: string;
  }> = {
    FICHE_1_RECEPTION_TRI: {
      titre: 'Expression des Besoins (Gérée en Partie 2)',
      titreCourt: 'Expression Besoins (P2)',
      num: 'P2',
      stepIndex: 0,
      icone: Layers,
      description: 'Validation synchronisée avec la Partie 2 (Expression des Besoins) — aucun doublon à saisir.',
      equipementParDefaut: 'Magasin Matières Premières & Zone tampon alimentation pulpeur'
    },
    FICHE_2_PULPAGE: {
      titre: 'Le pulpage (Hydrapulpeur 5m³)',
      titreCourt: '1. Pulpage',
      num: 'ÉTAPE 1',
      stepIndex: 1,
      icone: Droplets,
      description: 'Dosage papier sec, volume d’eau, additifs et mise en pâte dans l’hydrapulpeur.',
      equipementParDefaut: 'Hydrapulpeur haute consistance 5m³ & Pompe de refoulement'
    },
    FICHE_3_HOMOGENEISATION: {
      titre: "L'homogénéisation (Cuve & Crible)",
      titreCourt: '2. Homogénéisation',
      num: 'ÉTAPE 2',
      stepIndex: 2,
      icone: RefreshCw,
      description: 'Brassage continu cuve d’homogénéisation, épuration et dilution à consistance de formage.',
      equipementParDefaut: "Crible vibrant & Cuve d'homogénéisation à agitateur"
    },
    FICHE_5_MOULAGE: {
      titre: 'Le moulage (Rotatif Shuliy)',
      titreCourt: '3. Moulage',
      num: 'ÉTAPE 3',
      stepIndex: 3,
      icone: Settings,
      description: 'Aspiration sous vide, cadence et contrôle d’état des tamis inox.',
      equipementParDefaut: 'Mouleuse Rotative Shuliy SL-4-4 & Pompe à vide (-0.06 MPa)'
    },
    FICHE_6_DEMOULAGE: {
      titre: 'Vérification qualité en sortie de moulage',
      titreCourt: '4. Qualité Moulage',
      num: 'ÉTAPE 4',
      stepIndex: 4,
      icone: Sparkles,
      description: 'Contrôle visuel, intégrité des pointes et transfert des alvéoles fraîches avant séchage.',
      equipementParDefaut: 'Sortie moulage & Convoyeur de transfert'
    },
    FICHE_4_EAU_RECYCLEE: {
      titre: "Vérification du niveau d'eau recyclée",
      titreCourt: '5. Eau Recyclée',
      num: 'ÉTAPE 5',
      stepIndex: 5,
      icone: Droplets,
      description: "Relevé du niveau d'eau recyclée disponible (L ou m³) pour préparer la prochaine production.",
      equipementParDefaut: 'Bassin collecteur décantation & Réseau de pompage retour'
    },
    FICHE_7_SECHAGE: {
      titre: 'Le séchage (Tunnel Multi-zones)',
      titreCourt: '6. Séchage',
      num: 'ÉTAPE 6',
      stepIndex: 6,
      icone: Flame,
      description: 'Profil thermique (120°C à 160°C), vitesse convoyeur et suivi brûleur gaz/gasoil.',
      equipementParDefaut: 'Séchoir continu tunnel à gaz & Convoyeur à mailles'
    },
    FICHE_8_CONTROLE_QUALITE: {
      titre: 'Vérification qualité en sortie de séchage',
      titreCourt: '7. Qualité Séchage',
      num: 'ÉTAPE 7',
      stepIndex: 7,
      icone: ShieldCheck,
      description: 'Humidité résiduelle (7-9%), rigidité 30 œufs, test AKD et recyclage des rebuts au pulpeur.',
      equipementParDefaut: 'Humidimètre de contact, Balance & Table de contrôle'
    },
    FICHE_9_CONDITIONNEMENT: {
      titre: 'Le conditionnement (Fardeaux 100u)',
      titreCourt: '8. Conditionnement',
      num: 'ÉTAPE 8',
      stepIndex: 8,
      icone: Package,
      description: 'Empilage certifié en fardeaux de 100 unités, cerclage et étiquetage lot/shift.',
      equipementParDefaut: 'Table de cerclage mécanique & Presse de conditionnement'
    },
    FICHE_10_NETTOYAGE_CLOTURE: {
      titre: 'Le Stockage & Bilan de fin de cycle',
      titreCourt: '9. Stockage',
      num: 'ÉTAPE 9',
      stepIndex: 9,
      icone: Boxes,
      description: 'Mise en Stock Produits Finis, bilan du cycle (conformes, non conformes, eau & matière restantes) et clôture.',
      equipementParDefaut: 'Magasin Stock Produits Finis & Ligne Shuliy'
    },
    // Alias rétrocompatibilité
    FICHE_3_MOULAGE: {
      titre: 'Le moulage (Rotatif Shuliy)',
      titreCourt: '3. Moulage',
      num: 'ÉTAPE 3',
      stepIndex: 3,
      icone: Settings,
      description: 'Mouleuse Rotative Shuliy SL-4-4 & Pompe à vide',
      equipementParDefaut: 'Mouleuse Rotative Shuliy SL-4-4'
    },
    FICHE_4_SECHAGE_QC: {
      titre: 'Le séchage (Tunnel Multi-zones)',
      titreCourt: '6. Séchage',
      num: 'ÉTAPE 6',
      stepIndex: 6,
      icone: Flame,
      description: 'Séchoir continu tunnel à gaz/gasoil',
      equipementParDefaut: 'Séchoir continu tunnel'
    },
    FICHE_5_CONDITIONNEMENT: {
      titre: 'Le conditionnement (Fardeaux 100u)',
      titreCourt: '8. Conditionnement',
      num: 'ÉTAPE 8',
      stepIndex: 8,
      icone: Package,
      description: 'Table de cerclage mécanique',
      equipementParDefaut: 'Table de cerclage mécanique'
    },
    FICHE_6_NETTOYAGE_CLOTURE: {
      titre: 'Le Stockage & Bilan de fin de cycle',
      titreCourt: '9. Stockage',
      num: 'ÉTAPE 9',
      stepIndex: 9,
      icone: Boxes,
      description: 'Magasin Stock Produits Finis',
      equipementParDefaut: 'Magasin Stock Produits Finis'
    }
  };

  // Suite logique EXACTE du client (9 étapes, sans doublon Fiche 1)
  const FICHE_KEYS: DailyFicheType[] = [
    'FICHE_2_PULPAGE',
    'FICHE_3_HOMOGENEISATION',
    'FICHE_5_MOULAGE',
    'FICHE_6_DEMOULAGE',
    'FICHE_4_EAU_RECYCLEE',
    'FICHE_7_SECHAGE',
    'FICHE_8_CONTROLE_QUALITE',
    'FICHE_9_CONDITIONNEMENT',
    'FICHE_10_NETTOYAGE_CLOTURE'
  ];

  // Fiches filtrées par type sélectionné
  const currentFiches = useMemo(() => {
    return allFiches.filter(f => {
      if (f.typeFiche === selectedFicheType) return true;
      // Prise en compte des anciens types
      if (selectedFicheType === 'FICHE_5_MOULAGE' && f.typeFiche === 'FICHE_3_MOULAGE') return true;
      if (selectedFicheType === 'FICHE_7_SECHAGE' && f.typeFiche === 'FICHE_4_SECHAGE_QC') return true;
      if (selectedFicheType === 'FICHE_9_CONDITIONNEMENT' && f.typeFiche === 'FICHE_5_CONDITIONNEMENT') return true;
      if (selectedFicheType === 'FICHE_10_NETTOYAGE_CLOTURE' && f.typeFiche === 'FICHE_6_NETTOYAGE_CLOTURE') return true;
      return false;
    });
  }, [allFiches, selectedFicheType]);

  // Fiches du jour par étape (filtrées sur le cycle actif du jour pour permettre plusieurs cycles complets)
  const fichesDuJourParEtape = useMemo(() => {
    const map: Record<string, DailyOperationalSheetRecord[]> = {};
    FICHE_KEYS.forEach(k => { map[k] = []; });
    allFiches.forEach(f => {
      const sameCycle = selectedDateFilter !== todayStr || (f.cycleNumber || 1) === activeCycle;
      if (f.date === selectedDateFilter && sameCycle) {
        if (map[f.typeFiche]) {
          map[f.typeFiche].push(f);
        } else if (f.typeFiche === 'FICHE_3_MOULAGE' && map['FICHE_5_MOULAGE']) {
          map['FICHE_5_MOULAGE'].push(f);
        } else if (f.typeFiche === 'FICHE_4_SECHAGE_QC' && map['FICHE_7_SECHAGE']) {
          map['FICHE_7_SECHAGE'].push(f);
        } else if (f.typeFiche === 'FICHE_5_CONDITIONNEMENT' && map['FICHE_9_CONDITIONNEMENT']) {
          map['FICHE_9_CONDITIONNEMENT'].push(f);
        } else if (f.typeFiche === 'FICHE_6_NETTOYAGE_CLOTURE' && map['FICHE_10_NETTOYAGE_CLOTURE']) {
          map['FICHE_10_NETTOYAGE_CLOTURE'].push(f);
        }
      }
    });
    return map;
  }, [allFiches, selectedDateFilter, todayStr, activeCycle]);

  // État unifié de l'Expression des Besoins (Partie 2 ↔ Fiche 1) pour éviter tout doublon
  const demandesJour = useMemo(
    () =>
      allMaterialExitRequests.filter(r => {
        const sameCycle = selectedDateFilter !== todayStr || (r.cycleNumber || 1) === activeCycle;
        return r.date === selectedDateFilter && sameCycle;
      }),
    [allMaterialExitRequests, selectedDateFilter, todayStr, activeCycle]
  );
  const fiches1Jour = fichesDuJourParEtape['FICHE_1_RECEPTION_TRI'] || [];
  const expressionBesoinsValidee = useMemo(
    () =>
      demandesJour.some(r => r.statut === 'VALIDEE_ASSISTANTE' || r.statut === 'APPROUVEE_DESTOCKEE') ||
      fiches1Jour.some(f => f.statutValidation === 'VALIDE'),
    [demandesJour, fiches1Jour]
  );
  const expressionBesoinsEnAttente = useMemo(
    () =>
      !expressionBesoinsValidee &&
      (demandesJour.some(r => r.statut === 'EN_ATTENTE_AUTORISATION' || r.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE') ||
        fiches1Jour.some(f => f.statutValidation === 'EN_ATTENTE_VALIDATION')),
    [expressionBesoinsValidee, demandesJour, fiches1Jour]
  );
  const expressionBesoinsDejaSoumise = expressionBesoinsValidee || expressionBesoinsEnAttente;

  // Vérifier si une étape est déverrouillée séquentiellement (strict : l'étape précédente DOIT être APPROUVÉE)
  const isEtapeUnlocked = (ficheType: DailyFicheType): boolean => {
    const index = FICHE_KEYS.indexOf(ficheType);
    if (index <= 0) {
      // L'Étape 1 (Le pulpage) est ouverte dès que l'Expression des Besoins (Partie 2) est validée par l'Assistante
      return expressionBesoinsValidee;
    }

    const previousType = FICHE_KEYS[index - 1];
    const prevFiches = fichesDuJourParEtape[previousType] || [];
    return prevFiches.some(f => f.statutValidation === 'VALIDE');
  };

  // Incidents du jour
  const incidentsAujourdhui = useMemo(() => {
    return allIncidents.filter(inc => inc.date === selectedDateFilter);
  }, [allIncidents, selectedDateFilter]);

  // Modal de nouvelle fiche
  const [showModalNewFiche, setShowModalNewFiche] = useState(false);
  const [isSubmittingFiche, setIsSubmittingFiche] = useState(false);
  const [submitToast, setSubmitToast] = useState<{ title: string; message: string; isFiche1?: boolean } | null>(null);

  const showSubmitToast = (title: string, message: string, isFiche1 = false) => {
    setSubmitToast({ title, message, isFiche1 });
    setTimeout(() => {
      setSubmitToast(prev => (prev?.title === title && prev?.message === message ? null : prev));
    }, 5500);
  };

  // État du formulaire universel
  const [formDate, setFormDate] = useState(todayStr);
  const [formHeure, setFormHeure] = useState(currentTimeStr);
  const [formShift, setFormShift] = useState<ShiftType>('SHIFT_UNIQUE_JOURNEE');
  const [formAgent, setFormAgent] = useState('Cheikh Ndiaye');
  const [formChefEquipe, setFormChefEquipe] = useState('Amadou Bâ');
  const [formSignature, setFormSignature] = useState('Amadou BÂ - Visa Responsable de Production');

  // Déclaration incident simultané
  const [panneSurvenue, setPanneSurvenue] = useState(false);
  const [panneHeure, setPanneHeure] = useState(currentTimeStr);
  const [panneEquipement, setPanneEquipement] = useState('');
  const [panneNature, setPanneNature] = useState<IncidentNatureType>('PANNE_MECANIQUE');
  const [panneDureeMinutes, setPanneDureeMinutes] = useState(30);
  const [panneCause, setPanneCause] = useState('');
  const [panneMesures, setPanneMesures] = useState('');
  const [panneImpactAlveoles, setPanneImpactAlveoles] = useState(500);

  // Données Fiche 1 (Besoins)
  const [f1Origine, setF1Origine] = useState('Magasin Matières Premières Usine (Stock Trié Ngekhoh)');
  const [f1QuantiteKg, setF1QuantiteKg] = useState(2000);
  const [f1Etat, setF1Etat] = useState<'SEC' | 'HUMIDE' | 'SOUILLE'>('SEC');
  const [f1QuantiteConformeKg, setF1QuantiteConformeKg] = useState(2000);
  const [f1QuantiteRejeteeKg, setF1QuantiteRejeteeKg] = useState(0);
  const [f1NonConformites, setF1NonConformites] = useState('Amidon cationique : 16 kg | AKD hydrofuge : 25 kg | Eau procédé recyclée : 18 m³');
  const [f1ActionCorrective, setF1ActionCorrective] = useState('Sortie magasin validée par Bon N° BSP-2026-001 — Balles admises au pulpeur');

  // Données Fiche 2 (Hydrapulpage)
  const [f2Cuve, setF2Cuve] = useState('Hydrapulpeur Haute Consistance N°1 (5 m³)');
  const [f2QuantitePapierKg, setF2QuantitePapierKg] = useState(400);
  const [f2VolumeEauM3, setF2VolumeEauM3] = useState(4.5);
  const [f2EauRecupereeM3, setF2EauRecupereeM3] = useState(3.4);
  const [f2Additifs, setF2Additifs] = useState('Amidon cationique : 1.6 kg (4 kg/T) | AKD hydrofuge : 6.0 kg (1.5%)');
  const [f2DureeMinutes, setF2DureeMinutes] = useState(25);
  const [f2Aspect, setF2Aspect] = useState<'HOMOGENE' | 'GRUMEAUX'>('HOMOGENE');
  const [f2Correction, setF2Correction] = useState('Ajustement rotation rotor et réinjection eau claire');

  // Données Fiche 3 (Homogénéisation & Épuration)
  const [f3HomogCuve, setF3HomogCuve] = useState("Cuve d'Homogénéisation Pâte N°1 (5 m³)");
  const [f3ConsistanceFormage, setF3ConsistanceFormage] = useState(1.0);
  const [f3CribleVibrant, setF3CribleVibrant] = useState(true);
  const [f3ViscositePate, setF3ViscositePate] = useState<'FLUIDE_HOMOGENE' | 'GRUMEAUX' | 'TROP_DENSE'>('FLUIDE_HOMOGENE');
  const [f3AgitateurVitesse, setF3AgitateurVitesse] = useState('45 tr/min (brassage nominal continu)');

  // Données Fiche 4 (Eau Recyclée)
  const [f4NiveauBassinL, setF4NiveauBassinL] = useState(18000);
  const [f4EauReaspireeM3, setF4EauReaspireeM3] = useState(14.5);
  const [f4AppointEauPropreM3, setF4AppointEauPropreM3] = useState(3.5);
  const [f4CycleNum, setF4CycleNum] = useState(3);
  const [f4EtatFiltration, setF4EtatFiltration] = useState('Décantation nominale, eau clarifiée réinjectée');

  // Données Fiche 5 (Moulage Shuliy)
  const [f5Machine, setF5Machine] = useState('Mouleuse Rotative Shuliy SL-4-4 N°1');
  const [f5PressionVide, setF5PressionVide] = useState('-0.07 MPa (Optimal CDC : -0.06 à -0.08 MPa)');
  const [f5CadenceHoraire, setF5CadenceHoraire] = useState(2000);
  const [f5EtatTamisInox, setF5EtatTamisInox] = useState('Conforme - Toiles inox 4 faces propres et tendues');
  const [f5AlveolesMoulees, setF5AlveolesMoulees] = useState(14000);
  const [f5DebutMoulage, setF5DebutMoulage] = useState('08:30');
  const [f5FinMoulage, setF5FinMoulage] = useState('16:30');

  // Données Fiche 6 (Démoulage & Transfert)
  const [f6PressionSoufflage, setF6PressionSoufflage] = useState('0.45 bar (Soufflage doux régulé)');
  const [f6AlignementConvoyeur, setF6AlignementConvoyeur] = useState(true);
  const [f6IntegritePointes, setF6IntegritePointes] = useState<'PARFAITE' | 'DECHIRURES_LEGERES' | 'NON_CONFORME'>('PARFAITE');
  const [f6AlveolesTransferees, setF6AlveolesTransferees] = useState(13800);

  // Données Fiche 7 (Séchage Multi-zones)
  const [f7Sechoir, setF7Sechoir] = useState('Tunnel de séchage continu à convoyeur mailles');
  const [f7TempZone1, setF7TempZone1] = useState(130);
  const [f7TempZone2, setF7TempZone2] = useState(155);
  const [f7TempZone3, setF7TempZone3] = useState(110);
  const [f7VitesseConvoyeur, setF7VitesseConvoyeur] = useState('0.8 m/min (Transit 18 min)');
  const [f7ConsoCarburant, setF7ConsoCarburant] = useState('22 Litres Gasoil brûleur');

  // Données Fiche 8 (Contrôle Qualité & Tests Labo)
  const [f8HumiditePourcent, setF8HumiditePourcent] = useState(8.2);
  const [f8TestHydrofugeAKD, setF8TestHydrofugeAKD] = useState<'CONFORME' | 'NON_CONFORME'>('CONFORME');
  const [f8TestCharge30Oeufs, setF8TestCharge30Oeufs] = useState<'CONFORME' | 'NON_CONFORME'>('CONFORME');
  const [f8AlveolesRebutees, setF8AlveolesRebutees] = useState(180);
  const [f8RecyclagePulpeur, setF8RecyclagePulpeur] = useState(true);

  // Données Fiche 9 (Conditionnement & Stock PF)
  const [f9LotsConditionnes100u, setF9LotsConditionnes100u] = useState(136);
  const [f9TotalAlveoles, setF9TotalAlveoles] = useState(13600);
  const [f9PalettesConstituees, setF9PalettesConstituees] = useState(2);
  const [f9EmballageCerclage, setF9EmballageCerclage] = useState<'CONFORME' | 'NON_CONFORME'>('CONFORME');
  const [f9ZoneStockage, setF9ZoneStockage] = useState('Magasin Stock Produits Finis (Ngekhoh Quai 1)');

  // Données Fiche 10 (Nettoyage Ligne CIP & Clôture)
  const [f10LavageHautePressionTamis, setF10LavageHautePressionTamis] = useState(true);
  const [f10RincageCuvesCircuit, setF10RincageCuvesCircuit] = useState(true);
  const [f10CoupureSecurite380V, setF10CoupureSecurite380V] = useState(true);
  const [f10BilanMatiere, setF10BilanMatiere] = useState('Papier : 400 kg trié | Entrée PF : 13 600 alvéoles (Rdt: 34 alv/kg)');
  const [f10PassationConsignes, setF10PassationConsignes] = useState('Circuit propre, toiles inox dégagées, prêt pour démarrage shift suivant');
  const [f10AlveolesPretsPF, setF10AlveolesPretsPF] = useState(13600);
  const [f10PapierNonConformeKg, setF10PapierNonConformeKg] = useState(15);
  const [f10EauRestanteLitres, setF10EauRestanteLitres] = useState(1800);
  const [f10MatiereRestanteKg, setF10MatiereRestanteKg] = useState(50);

  // Ouvrir modal en vérifiant les alertes bloquantes, le doublon Fiche 1 et l'ordre séquentiel
  const handleOpenModal = () => {
    if (alertesBloquantes.length > 0) {
      alert(`🚨 PRODUCTION BLOQUÉE (${alertesBloquantes.length} alerte(s) active(s)) :\n\nLe processus opérationnel est suspendu tant que l'alerte n'a pas été traitée dans « Annonces & Alertes » (bouton « Traiter »).\n\nCliquez sur « Traiter » pour débloquer et poursuivre l'opération.`);
      return;
    }

    if (selectedFicheType === 'FICHE_1_RECEPTION_TRI' && expressionBesoinsDejaSoumise) {
      if (expressionBesoinsValidee) {
        alert('✅ Expression des Besoins déjà validée depuis la Partie 2.\nAucun doublon nécessaire sur la Fiche 1 — vous êtes redirigé vers la Fiche 2 (Pulpage).');
        setSelectedFicheType('FICHE_2_PULPAGE');
      } else {
        alert('⏳ Expression des Besoins déjà transmise depuis la Partie 2.\nElle est en attente de validation par l\'Assistante — inutile de la re-saisir dans la Fiche 1.');
      }
      return;
    }

    const unlocked = isEtapeUnlocked(selectedFicheType);
    if (!unlocked) {
      const index = FICHE_KEYS.indexOf(selectedFicheType);
      if (index <= 0) {
        alert(
          `⏳ VALIDATION ASSISTANTE REQUISE :\n\n` +
          `L'Expression des Besoins du ${selectedDateFilter} (Partie 2) doit d'abord être transmise et validée par l'Assistante avant de pouvoir ouvrir l'Étape 1 (Le pulpage).`
        );
        return;
      }
      const prevType = FICHE_KEYS[index - 1];
      const prevCfg = fichesConfig[prevType] || { num: 'Étape précédente', titreCourt: '' };
      alert(`⚠️ ORDRE DE PRODUCTION SÉQUENTIEL OBLIGATOIRE :\n\nVous ne pouvez pas ouvrir ${fichesConfig[selectedFicheType]?.num} (${fichesConfig[selectedFicheType]?.titreCourt}) tant que l'étape précédente (${prevCfg.num} : ${prevCfg.titreCourt}) n'a pas été renseignée pour le ${selectedDateFilter} !`);
      return;
    }

    setPanneEquipement(fichesConfig[selectedFicheType]?.equipementParDefaut || '');
    setPanneSurvenue(false);
    setPanneHeure(currentTimeStr);
    setPanneCause('');
    setPanneMesures('');
    setIsSubmittingFiche(false);
    setShowModalNewFiche(true);
  };

  const handleCreateFiche = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingFiche) return;
    if (isAuditeur) {
      alert('Mode lecture seule : le Contrôleur / Auditeur ne peut pas enregistrer de fiche opérationnelle.');
      return;
    }
    if (alertesBloquantes.length > 0) {
      alert(`🚨 PRODUCTION BLOQUÉE (${alertesBloquantes.length} alerte(s) active(s)) :\n\nVeuillez traiter l'alerte active (bouton « Traiter ») pour débloquer et poursuivre l'opération.`);
      return;
    }

    const index = FICHE_KEYS.indexOf(selectedFicheType);
    const targetCycle = formDate === todayStr ? activeCycle : 1;
    if (index === 0) {
      const reqValideeDate = allMaterialExitRequests.some(
        r => r.date === formDate && (r.cycleNumber || 1) === targetCycle && (r.statut === 'VALIDEE_ASSISTANTE' || r.statut === 'APPROUVEE_DESTOCKEE')
      );
      const f1ValideeDate = allFiches.some(
        f => f.date === formDate && (f.cycleNumber || 1) === targetCycle && f.typeFiche === 'FICHE_1_RECEPTION_TRI' && f.statutValidation === 'VALIDE'
      );
      if (!reqValideeDate && !f1ValideeDate) {
        alert(`⏳ ATTENTE VALIDATION ASSISTANTE : L'Expression des Besoins (Partie 2) du Cycle #${targetCycle} (${formDate}) doit d'abord être validée par l'Assistante avant de démarrer le pulpage.`);
        return;
      }
    } else if (index > 0) {
      const prevType = FICHE_KEYS[index - 1];
      const prevFiches = allFiches.filter(f => (f.typeFiche === prevType || (prevType === 'FICHE_5_MOULAGE' && f.typeFiche === 'FICHE_3_MOULAGE')) && f.date === formDate && (f.cycleNumber || 1) === targetCycle);
      if (prevFiches.length === 0) {
        alert(`⚠️ ORDRE SÉQUENTIEL NON RESPECTÉ : L'étape précédente (${fichesConfig[prevType]?.num}) du Cycle #${targetCycle} doit être complétée pour le ${formDate} avant de valider cette étape.`);
        return;
      }
      if (!prevFiches.some(f => f.statutValidation === 'VALIDE')) {
        alert(`⏳ APPROBATION ASSISTANTE / DIRECTEUR REQUISE : L'étape précédente (${fichesConfig[prevType]?.num} : ${fichesConfig[prevType]?.titreCourt}) a été soumise mais n'a pas encore été approuvée par l'Assistante ou le Directeur.`);
        return;
      }
    }

    let donnees: Record<string, any> = {};

    if (selectedFicheType === 'FICHE_1_RECEPTION_TRI') {
      donnees = {
        sourceMatiere: f1Origine,
        quantitePapierDemandeeKg: Number(f1QuantiteKg),
        etatConformiteLot: f1Etat,
        quantiteAdmisePulpeurKg: Number(f1QuantiteConformeKg),
        ecartRejetKg: Number(f1QuantiteRejeteeKg),
        additifsDemandes: f1NonConformites,
        visaMagasinBonSortie: f1ActionCorrective
      };
    } else if (selectedFicheType === 'FICHE_2_PULPAGE') {
      const volEau = Number(f2VolumeEauM3) || 0;
      const recupEau = Number(f2EauRecupereeM3) || 0;
      const appoint = Math.max(0, volEau - recupEau);
      const tauxRecyc = volEau > 0 ? Math.round((recupEau / volEau) * 100) : 0;
      donnees = {
        cuveUtilisee: f2Cuve,
        quantitePapierIntroduiteKg: Number(f2QuantitePapierKg),
        volumeEauM3: volEau,
        eauRecupereeM3: recupEau,
        eauConsommeeM3: appoint,
        tauxRecyclageEauPourcent: tauxRecyc,
        additifsUtilises: f2Additifs,
        dureePulpageMinutes: Number(f2DureeMinutes),
        aspectPate: f2Aspect,
        correctionAppliquee: f2Correction
      };
    } else if (selectedFicheType === 'FICHE_3_HOMOGENEISATION') {
      donnees = {
        cuveHomogeneisation: f3HomogCuve,
        consistanceFormagePourcent: Number(f3ConsistanceFormage),
        cribleVibrantActif: f3CribleVibrant,
        viscositePate: f3ViscositePate,
        vitesseAgitateur: f3AgitateurVitesse
      };
    } else if (selectedFicheType === 'FICHE_4_EAU_RECYCLEE') {
      donnees = {
        niveauBassinLitres: Number(f4NiveauBassinL),
        eauReaspireeM3: Number(f4EauReaspireeM3),
        appointEauPropreM3: Number(f4AppointEauPropreM3),
        cycleNumero: Number(f4CycleNum),
        etatFiltrationDecantation: f4EtatFiltration
      };
    } else if (selectedFicheType === 'FICHE_5_MOULAGE' || selectedFicheType === 'FICHE_3_MOULAGE') {
      donnees = {
        machineMoulageNumero: f5Machine,
        pressionVideAspiration: f5PressionVide,
        cadenceHoraireReelle: Number(f5CadenceHoraire),
        etatTamisToilesInox: f5EtatTamisInox,
        nombreAlveolesProduites: Number(f5AlveolesMoulees),
        debutProduction: f5DebutMoulage,
        finProduction: f5FinMoulage
      };
    } else if (selectedFicheType === 'FICHE_6_DEMOULAGE') {
      donnees = {
        pressionSoufflageAir: f6PressionSoufflage,
        alignementConvoyeurMailles: f6AlignementConvoyeur,
        integritePointesAlveoles: f6IntegritePointes,
        alveolesTransfereesSechoir: Number(f6AlveolesTransferees)
      };
    } else if (selectedFicheType === 'FICHE_7_SECHAGE' || selectedFicheType === 'FICHE_4_SECHAGE_QC') {
      donnees = {
        sechoirUtilise: f7Sechoir,
        temperatureZone1: `${f7TempZone1}°C`,
        temperatureZone2: `${f7TempZone2}°C`,
        temperatureZone3: `${f7TempZone3}°C`,
        vitesseConvoyeurTransit: f7VitesseConvoyeur,
        consommationCarburantBruleur: f7ConsoCarburant
      };
    } else if (selectedFicheType === 'FICHE_8_CONTROLE_QUALITE') {
      donnees = {
        humiditeResiduelleMesuree: `${f8HumiditePourcent}% (Cible CDC : 7-9%)`,
        testHydrofugeAKD: f8TestHydrofugeAKD,
        testChargeRigidite30Oeufs: f8TestCharge30Oeufs,
        alveolesRebuteesQuantite: Number(f8AlveolesRebutees),
        destinationRebuts: f8RecyclagePulpeur ? 'Réinjection directe en cuve pulpeur (0% perte matière)' : 'Déclassé'
      };
    } else if (selectedFicheType === 'FICHE_9_CONDITIONNEMENT' || selectedFicheType === 'FICHE_5_CONDITIONNEMENT') {
      donnees = {
        fardeauxConditionnes100u: Number(f9LotsConditionnes100u),
        totalAlveolesEmballees: Number(f9LotsConditionnes100u) * 100,
        palettesConstituees: Number(f9PalettesConstituees),
        etatFardeauxCerclage: f9EmballageCerclage,
        zoneStockageEntreePF: f9ZoneStockage
      };
    } else if (selectedFicheType === 'FICHE_10_NETTOYAGE_CLOTURE' || selectedFicheType === 'FICHE_6_NETTOYAGE_CLOTURE') {
      donnees = {
        lavageHautePressionTamisInox: f10LavageHautePressionTamis,
        rincageCuvesEtTuyauterie: f10RincageCuvesCircuit,
        coupureSecuriteAlimentation380V: f10CoupureSecurite380V,
        alveolesPretsStockPF: Number(f10AlveolesPretsPF),
        papierNonConformeKg: Number(f10PapierNonConformeKg),
        eauRestanteLitres: Number(f10EauRestanteLitres),
        matiereRestanteKg: Number(f10MatiereRestanteKg),
        bilanMatiereShift: f10BilanMatiere,
        passationConsignesQuart: f10PassationConsignes
      };
    }

    if (panneSurvenue) {
      donnees.incidentPanne = {
        survenue: true,
        heure: panneHeure,
        equipement: panneEquipement || fichesConfig[selectedFicheType]?.equipementParDefaut,
        nature: panneNature,
        dureeMinutes: Number(panneDureeMinutes),
        cause: panneCause || 'Arrêt d’urgence / Panne mécanique sur la ligne',
        mesures: panneMesures || 'Intervention de l’opérateur et responsable de production',
        impactAlveoles: Number(panneImpactAlveoles)
      };
    }

    const countExisting = allFiches.filter(f => f.typeFiche === selectedFicheType && f.date === formDate).length;
    const stepNum = fichesConfig[selectedFicheType]?.stepIndex || 0;
    const cycleSuffix = formDate === todayStr && activeCycle > 1 ? `-C${activeCycle}` : '';
    const numeroFicheGenere = `E${stepNum}-${formDate.replace(/-/g, '')}${cycleSuffix}-${String(countExisting + 1).padStart(3, '0')}`;

    const isFiche1 = selectedFicheType === 'FICHE_1_RECEPTION_TRI';

    // Règle stricte client : TOUTES les fiches (1 à 9) partent en EN_ATTENTE_VALIDATION
    // et doivent être approuvées par l'Assistante.
    const statutInitial: DailyOperationalSheetRecord['statutValidation'] = 'EN_ATTENTE_VALIDATION';

    const newRecord: DailyOperationalSheetRecord = {
      id: `${numeroFicheGenere}-${Date.now().toString().slice(-4)}`,
      numeroFiche: numeroFicheGenere,
      typeFiche: selectedFicheType,
      date: formDate,
      heure: formHeure,
      shift: formShift,
      agentResponsable: formAgent,
      chefEquipe: formChefEquipe,
      signatureChefEquipe: formSignature,
      donnees,
      cycleNumber: formDate === todayStr ? activeCycle : 1,
      statutValidation: statutInitial
    };

    const cfg = fichesConfig[selectedFicheType];
    const isCloture = selectedFicheType === 'FICHE_10_NETTOYAGE_CLOTURE' || selectedFicheType === 'FICHE_6_NETTOYAGE_CLOTURE';
    const snapshotPanne = panneSurvenue
      ? {
          heure: panneHeure,
          dureeMinutes: Number(panneDureeMinutes),
          equipement: panneEquipement || cfg?.equipementParDefaut || 'Ligne Shuliy',
          nature: (panneNature as any) || 'PANNE_MECANIQUE',
          cause: panneCause || 'Déclaré depuis la fiche opérationnelle',
          mesures: panneMesures || 'Intervention immédiate de maintenance',
          impactAlveoles: Number(panneImpactAlveoles),
        }
      : null;
    const snapshotCloture = {
      alveolesPretsPF: f10AlveolesPretsPF,
      papierNonConformeKg: f10PapierNonConformeKg,
      eauRestanteLitres: f10EauRestanteLitres,
      matiereRestanteKg: f10MatiereRestanteKg,
    };

    const withTimeout = <T,>(promise: Promise<T>, ms = 2500): Promise<T | void> =>
      Promise.race([
        promise,
        new Promise<void>(resolve => setTimeout(resolve, ms)),
      ]);

    try {
      setIsSubmittingFiche(true);
      await withTimeout(db.dailyOperationalSheets.add(newRecord), 2500);

      // Fermeture immédiate du modal : les écritures secondaires ne bloquent jamais l'interface
      setShowModalNewFiche(false);
      setSelectedDateFilter(formDate);
      setIsSubmittingFiche(false);

      if (isFiche1) {
        const qtePapier = donnees.quantitePapierDemandeeKg || 0;
        showSubmitToast(
          `Expression des besoins enregistrée (${numeroFicheGenere})`,
          `${qtePapier} kg papier carton — transmise à l'Assistante et au Magasinier.`,
          true
        );
      } else {
        showSubmitToast(
          `${cfg?.num || 'Fiche'} transmise (${numeroFicheGenere})`,
          `En attente d'approbation Assistante / Direction — notification envoyée en temps réel.`,
          false
        );
      }

      // Traitements secondaires en arrière-plan (notifications, demande magasin, incident)
      void (async () => {
        try {
          if (isFiche1) {
            const qtePapier = donnees.quantitePapierDemandeeKg || 0;
            const nowIso = new Date().toISOString();

            await db.notifications.add({
              id: `notif-f1-assist-${Date.now()}`,
              type: 'stock',
              title: `🔔 Fiche 1 : Expression des Besoins en attente de validation`,
              message: `${formChefEquipe} a renseigné la Fiche 1 (${numeroFicheGenere}) : ${qtePapier} kg de papier carton demandé. En attente de votre validation pour autoriser le magasinier.`,
              date: nowIso,
              isRead: false
            });

            await db.notifications.add({
              id: `notif-f1-mag-${Date.now()}`,
              type: 'stock',
              title: `📋 Fiche 1 : Demande de besoins soumise (Attente validation Assistante)`,
              message: `${formChefEquipe} a émis l'expression des besoins (${numeroFicheGenere}) pour ${qtePapier} kg. Statut : EN ATTENTE VALIDATION ASSISTANTE. Consultez la fiche ; attendez la validation pour sortir les matières.`,
              date: nowIso,
              isRead: false
            });

            const numDemande = `DSM-${formDate.replace(/-/g, '')}-F1`;
            const reqExistante = await db.materialExitRequests.where('numeroDemande').equals(numDemande).first();
            if (!reqExistante) {
              const newReq: MaterialExitRequest = {
                id: `dsm-f1-${Date.now()}`,
                numeroDemande: numDemande,
                date: formDate,
                heure: formHeure,
                mpId: 'mp-occ-01',
                mpNom: 'Balles Cartons Recyclés OCC 100%',
                quantiteKgDemandee: qtePapier,
                shift: formShift,
                ligneProduction: 'Ligne Shuliy 4 Faces',
                demandeurNom: formChefEquipe,
                motifBesoins: `Fiche 1 Opérationnelle (${numeroFicheGenere}) — Expression des besoins pulpeur`,
                statut: 'EN_ATTENTE_AUTORISATION',
                observations: `Généré depuis la Fiche 1 : ${donnees.sourceMatiere || 'Balles OCC'} - Conformité lot: ${donnees.etatConformiteLot || 'A_VERIFIER'}`
              };
              await db.materialExitRequests.add(newReq);
            }
          } else {
            const resumeCloture = isCloture
              ? `\n• Prêt Stock PF : ${Number(snapshotCloture.alveolesPretsPF).toLocaleString('fr-FR')} alvéoles\n• Papier non conforme : ${snapshotCloture.papierNonConformeKg} kg\n• Eau restante : ${snapshotCloture.eauRestanteLitres} L\n• Matière restante : ${snapshotCloture.matiereRestanteKg} kg`
              : '';
            await db.notifications.add({
              id: `notif-fiche-${Date.now()}`,
              type: 'production',
              title: isCloture
                ? `⏳ Bilan Fin de Cycle en attente d'approbation — ${numeroFicheGenere} (${formHeure})`
                : `⏳ ${cfg?.num} en attente d'approbation Assistante : ${cfg?.titreCourt} (${formHeure})`,
              message: `${formChefEquipe} a soumis ${cfg?.num} (${numeroFicheGenere}) à ${formHeure} le ${formDate}. Statut : EN ATTENTE D'APPROBATION ASSISTANTE.${resumeCloture}`,
              date: new Date().toISOString(),
              heure: formHeure,
              auteurNom: formChefEquipe,
              auteurRole: 'RESPONSABLE_PRODUCTION',
              priorite: isCloture ? 'HAUTE' : 'NORMALE',
              isRead: false
            });
          }

          if (snapshotPanne) {
            const incidentId = `INC-${Date.now()}`;
            const newIncident: MachineIncidentRecord = {
              id: incidentId,
              numeroIncident: incidentId,
              date: formDate,
              heureDebut: snapshotPanne.heure,
              heureFin: snapshotPanne.heure,
              dureeArretMinutes: snapshotPanne.dureeMinutes,
              dureeArretHeures: Math.round(snapshotPanne.dureeMinutes / 60 * 100) / 100,
              equipementConcerne: snapshotPanne.equipement,
              natureIncident: snapshotPanne.nature,
              causeIdentifiee: snapshotPanne.cause,
              mesuresPrises: snapshotPanne.mesures,
              recoursAssistanceExterieure: false,
              impactProductionAlveoles: snapshotPanne.impactAlveoles,
              responsableResolution: formChefEquipe,
              statutCloture: 'RESOLU',
            };
            await db.machineIncidents.add(newIncident);
          }
        } catch (bgErr) {
          console.error('Erreur traitements secondaires fiche opérationnelle:', bgErr);
        }
      })();
    } catch (err) {
      console.error("Erreur création fiche opérationnelle:", err);
      alert("Erreur lors de l'enregistrement de la fiche");
    } finally {
      setIsSubmittingFiche(false);
    }
  };

  const handleDeleteFiche = async (id: string) => {
    if (isAuditeur) {
      alert('Mode lecture seule : le Contrôleur / Auditeur ne peut pas supprimer une fiche opérationnelle.');
      return;
    }
    if (confirm(`Confirmez-vous la suppression de la fiche ${id} ?`)) {
      await db.dailyOperationalSheets.delete(id);
    }
  };

  const handleExportPdf = async (fiche: DailyOperationalSheetRecord) => {
    await exportFicheOperationnellePdf(fiche, '#1e3a8a');
  };

  // ── Action : Approbation d'une fiche opérationnelle par l'Assistante ──
  const handleValiderFiche1ParAssistante = async (fiche: DailyOperationalSheetRecord) => {
    if (!isAssistante) {
      alert("Seule l'Assistante de Direction ou le Directeur d'Usine peut approuver les fiches opérationnelles.");
      return;
    }
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const assistanteNom = currentUser?.name || 'Assistante de Direction';
    const isF1 = fiche.typeFiche === 'FICHE_1_RECEPTION_TRI';
    const cfg = fichesConfig[fiche.typeFiche];

    await db.dailyOperationalSheets.update(fiche.id, {
      statutValidation: 'VALIDE',
      dateValidation: dateStr,
      heureValidation: timeStr,
      valideParRole: 'ASSISTANTE',
      valideParNom: assistanteNom
    });

    if (isF1) {
      const pendingReqs = await db.materialExitRequests
        .filter(r => r.date === fiche.date && (r.statut === 'EN_ATTENTE_AUTORISATION' || r.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE'))
        .toArray();

      for (const req of pendingReqs) {
        await db.materialExitRequests.update(req.id, {
          statut: 'VALIDEE_ASSISTANTE',
          valideeParAssistante: assistanteNom,
          dateValidationAssistante: dateStr,
          heureValidationAssistante: timeStr,
          commentaireAssistante: `Fiche ${fiche.numeroFiche} validée par l'Assistante — Sortie magasin autorisée.`
        });
      }

      await db.notifications.add({
        id: `notif-mag-f1val-${Date.now()}`,
        type: 'stock',
        title: `✅ Expression des Besoins validée par l'Assistante (${fiche.numeroFiche})`,
        message: `${assistanteNom} a validé la demande de ${fiche.chefEquipe}. Vous pouvez procéder à la sortie physique du stock.`,
        date: now.toISOString(),
        heure: timeStr,
        isRead: false
      });
    }

    await db.notifications.add({
      id: `notif-prod-fval-${Date.now()}`,
      type: 'production',
      title: `✅ ${cfg?.num || 'Fiche'} approuvée par l'Assistante (${fiche.numeroFiche})`,
      message: `${assistanteNom} a approuvé ${cfg?.titreCourt || fiche.numeroFiche} à ${timeStr}.`,
      date: now.toISOString(),
      heure: timeStr,
      isRead: false
    });

    await db.auditLogs.add({
      id: `audit-f-val-${Date.now()}`,
      timestamp: now.toISOString(),
      userNom: assistanteNom,
      userRole: 'ASSISTANTE',
      action: isF1 ? 'VALIDATION_ASSISTANTE_FICHE_1' : 'APPROBATION_ASSISTANTE_FICHE_PROD',
      entite: 'PRODUCTION',
      description: `${cfg?.num || 'Fiche'} (${fiche.numeroFiche}) approuvée par ${assistanteNom}.`
    });

    alert(`✅ ${cfg?.num || 'FICHE'} APPROUVÉE PAR L'ASSISTANTE !\n\n• Fiche : ${fiche.numeroFiche}\n• Approuvée par : ${assistanteNom}`);
  };

  return (
    <div className="space-y-6">
      {/* HEADER DE SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
              Procédure Usine Certifiée (9 Étapes)
            </span>
            <span className="text-xs text-slate-400 font-mono">CDC Section 5.1 & 5.2</span>
          </div>
          <h2 className="text-xl font-black tracking-tight">Fiches Opérationnelles de Production</h2>
          <p className="text-xs text-slate-300">
            Traçabilité séquentielle complète : de l’Expression de Besoins jusqu’au Nettoyage final
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {selectedFicheType === 'FICHE_1_RECEPTION_TRI' && expressionBesoinsValidee ? (
            <button
              onClick={() => setSelectedFicheType('FICHE_2_PULPAGE')}
              className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 font-black text-xs transition-all shadow-lg flex items-center gap-2 cursor-pointer active:scale-95"
            >
              <ArrowRight className="w-4 h-4" />
              <span>Passer à la Fiche 2 (Pulpage)</span>
            </button>
          ) : (
            <button
              onClick={handleOpenModal}
              disabled={alertesBloquantes.length > 0 || (selectedFicheType === 'FICHE_1_RECEPTION_TRI' && expressionBesoinsEnAttente)}
              className={`px-4 py-2.5 rounded-2xl font-black text-xs transition-all flex items-center gap-2 ${
                alertesBloquantes.length > 0 || (selectedFicheType === 'FICHE_1_RECEPTION_TRI' && expressionBesoinsEnAttente)
                  ? 'bg-slate-600 text-slate-300 cursor-not-allowed'
                  : 'bg-indigo-600 hover:bg-indigo-500 shadow-lg shadow-indigo-900/40 cursor-pointer active:scale-95'
              }`}
            >
              {alertesBloquantes.length > 0 ? <Lock className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>
                {alertesBloquantes.length > 0
                  ? 'Production bloquée (Alerte)'
                  : selectedFicheType === 'FICHE_1_RECEPTION_TRI' && expressionBesoinsEnAttente
                  ? 'Déjà transmise (Partie 2)'
                  : `Renseigner ${fichesConfig[selectedFicheType]?.num}`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* BANNIÈRE ANTI-DOUBLON FICHE 1 ↔ PARTIE 2 (EXPRESSION DES BESOINS) */}
      {selectedFicheType === 'FICHE_1_RECEPTION_TRI' && expressionBesoinsDejaSoumise && (
        <div className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          expressionBesoinsValidee
            ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
            : 'bg-amber-50 border-amber-300 text-amber-950'
        }`}>
          <div className="flex items-start gap-2.5">
            {expressionBesoinsValidee ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div>
              <h4 className="text-xs font-black">
                {expressionBesoinsValidee
                  ? 'Expression des Besoins déjà validée depuis la Partie 2 (aucun doublon requis)'
                  : 'Expression des Besoins déjà soumise depuis la Partie 2 (en attente Assistante)'}
              </h4>
              <p className="text-[11px] mt-0.5 opacity-90">
                {expressionBesoinsValidee
                  ? "La validation a déjà été effectuée pour le " + selectedDateFilter + ". Vous pouvez directement renseigner la Fiche 2 (Pulpage) et les fiches suivantes."
                  : "Inutile de re-saisir ou re-valider la Fiche 1 ici. Dès que l'Assistante valide la demande issue de la Partie 2, la Fiche 2 sera débloquée automatiquement."}
              </p>
            </div>
          </div>
          {expressionBesoinsValidee && (
            <button
              type="button"
              onClick={() => setSelectedFicheType('FICHE_2_PULPAGE')}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shrink-0 flex items-center gap-1.5 cursor-pointer"
            >
              <span>Aller à la Fiche 2 →</span>
            </button>
          )}
        </div>
      )}

      {/* BOUTON BOUCLE DE PRODUCTION APRÈS CLÔTURE (FICHE 10) */}
      {(selectedFicheType === 'FICHE_10_NETTOYAGE_CLOTURE' || selectedFicheType === 'FICHE_6_NETTOYAGE_CLOTURE') &&
        (fichesDuJourParEtape['FICHE_10_NETTOYAGE_CLOTURE'] || []).length > 0 &&
        onStartNewCycle && (
          <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-black text-emerald-950">
                ✅ Cycle de production clôturé — Bilan transmis à l'Assistante
              </h4>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                Eau recyclée relevée (Étape 5 / Stockage) : <strong>{Number((fichesDuJourParEtape['FICHE_4_EAU_RECYCLEE']?.[0]?.donnees?.niveauBassinLitres) ?? (fichesDuJourParEtape['FICHE_10_NETTOYAGE_CLOTURE']?.[0]?.donnees?.eauRestanteLitres) ?? f10EauRestanteLitres)} L</strong>. Cliquez pour démarrer un nouveau cycle avec cette réserve pré-remplie.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const eauRestante = Number((fichesDuJourParEtape['FICHE_4_EAU_RECYCLEE']?.[0]?.donnees?.niveauBassinLitres) ?? (fichesDuJourParEtape['FICHE_10_NETTOYAGE_CLOTURE']?.[0]?.donnees?.eauRestanteLitres) ?? f10EauRestanteLitres);
                onStartNewCycle(eauRestante);
              }}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shrink-0 flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Nouveau cycle de production</span>
            </button>
          </div>
        )}

      {/* SÉLECTEUR HORIZONTAL DES 9 ÉTAPES SÉQUENTIELLES DU CLIENT */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-2">
        {FICHE_KEYS.map((k, index) => {
          const cfg = fichesConfig[k];
          const isSelected = selectedFicheType === k;
          const unlocked = isEtapeUnlocked(k);
          const fichesJour = fichesDuJourParEtape[k] || [];
          const isFiche1 = k === 'FICHE_1_RECEPTION_TRI';
          const isDone = isFiche1
            ? expressionBesoinsValidee
            : fichesJour.some(f => f.statutValidation === 'VALIDE');
          const isPending = isFiche1
            ? expressionBesoinsEnAttente
            : !isDone && fichesJour.some(f => f.statutValidation === 'EN_ATTENTE_VALIDATION');
          const Icone = cfg.icone;

          return (
            <button
              key={k}
              onClick={() => setSelectedFicheType(k)}
              className={`p-2.5 rounded-2xl border text-left transition-all relative flex flex-col justify-between ${
                isSelected
                  ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg ring-2 ring-indigo-400 scale-[1.02]'
                  : unlocked
                  ? isDone
                    ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                    : isPending
                    ? 'bg-amber-50/80 border-amber-300 text-amber-950 hover:bg-amber-100'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  : 'bg-slate-100 border-slate-200 text-slate-400 opacity-60'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                    isSelected ? 'bg-white/20 text-white' : isDone ? 'bg-emerald-200 text-emerald-900' : isPending ? 'bg-amber-200 text-amber-900' : 'bg-slate-200 text-slate-700'
                  }`}>
                    {cfg.num}
                  </span>
                  {!unlocked ? (
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                  ) : isDone ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : isPending ? (
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                  )}
                </div>
                <div className="flex items-center gap-1 my-1 min-w-0">
                  <Icone className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-indigo-600'}`} />
                  <span className="font-extrabold text-[11px] leading-tight truncate">{cfg.titreCourt}</span>
                </div>
              </div>

              <div className="mt-1 pt-1 border-t border-slate-200/40 text-[9px] flex items-center justify-between">
                <span>Jour :</span>
                <strong>
                  {isFiche1
                    ? isDone
                      ? 'Validée (P2)'
                      : isPending
                      ? 'Attente'
                      : '0'
                    : isDone
                    ? `${fichesJour.filter(f => f.statutValidation === 'VALIDE').length} approuvée(s)`
                    : isPending
                    ? '⏳ Attente Assist.'
                    : '0'}
                </strong>
              </div>
            </button>
          );
        })}
      </div>

      {/* BANNIÈRE DÉTAIL DE L'ÉTAPE SÉLECTIONNÉE */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 shrink-0">
            {React.createElement(fichesConfig[selectedFicheType]?.icone || Layers, { className: "w-5 h-5" })}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-black text-sm text-slate-900">{fichesConfig[selectedFicheType]?.titre}</h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800">
                Étape {fichesConfig[selectedFicheType]?.stepIndex} sur 9
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{fichesConfig[selectedFicheType]?.description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={selectedDateFilter}
            onChange={e => setSelectedDateFilter(e.target.value)}
            className="text-xs font-bold p-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-800"
          />
          {!(selectedFicheType === 'FICHE_1_RECEPTION_TRI' && expressionBesoinsDejaSoumise) && (
            <button
              onClick={handleOpenModal}
              disabled={alertesBloquantes.length > 0}
              className={`px-3 py-2 rounded-xl font-black text-xs flex items-center gap-1.5 shrink-0 ${
                alertesBloquantes.length > 0
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  : 'bg-indigo-600 text-white hover:bg-indigo-500'
              }`}
            >
              {alertesBloquantes.length > 0 ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{alertesBloquantes.length > 0 ? 'Bloqué (Alerte)' : 'Ajouter fiche'}</span>
            </button>
          )}
        </div>
      </div>

      {/* TABLEAU HISTORIQUE DES FICHES ENREGISTRÉES POUR CETTE ÉTAPE */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h4 className="font-black text-xs text-slate-900 uppercase tracking-wider">
              Historique — {fichesConfig[selectedFicheType]?.titreCourt}
            </h4>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
              {currentFiches.length} enregistrement(s)
            </span>
          </div>

          <div className="w-64">
            <input
              type="text"
              placeholder="Rechercher par N° fiche, opérateur..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-600 font-extrabold uppercase text-[10px]">
              <tr>
                <th className="p-3">N° Fiche & Date</th>
                <th className="p-3">Horaires & Shift</th>
                <th className="p-3">Opérateur & Chef</th>
                <th className="p-3">Données Clés de l'Étape</th>
                <th className="p-3">Statut & Panne</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {currentFiches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    <Layers className="w-8 h-8 mx-auto mb-2 opacity-40 text-slate-400" />
                    Aucune fiche enregistrée pour cette étape. Cliquez sur « Renseigner {fichesConfig[selectedFicheType]?.num} » pour démarrer.
                  </td>
                </tr>
              ) : (
                currentFiches
                  .filter(f => 
                    f.numeroFiche.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    f.agentResponsable.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    f.chefEquipe.toLowerCase().includes(searchTerm.toLowerCase())
                  )
                  .map(fiche => {
                    const aPanne = fiche.donnees?.incidentPanne?.survenue;
                    const panneInfo = fiche.donnees?.incidentPanne;

                    return (
                      <tr key={fiche.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-3">
                          <strong className="font-mono text-indigo-700 block">{fiche.numeroFiche}</strong>
                          <span className="text-[10px] text-slate-400">{fiche.date}</span>
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{fiche.heure}</div>
                          <span className="text-[10px] text-slate-500">Shift Unique 8h</span>
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{fiche.agentResponsable}</div>
                          <span className="text-[10px] text-slate-500">Visa : {fiche.chefEquipe}</span>
                        </td>
                        <td className="p-3 max-w-xs text-[11px] space-y-0.5">
                          {Object.entries(fiche.donnees || {})
                            .filter(([k]) => k !== 'incidentPanne')
                            .slice(0, 3)
                            .map(([k, v]) => (
                              <div key={k} className="truncate">
                                <span className="text-slate-500 font-semibold">{k} :</span>{' '}
                                <strong className="text-slate-800">{String(v)}</strong>
                              </div>
                            ))}
                        </td>
                        <td className="p-3">
                          {fiche.statutValidation === 'EN_ATTENTE_VALIDATION' ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                                <Clock className="w-3 h-3 text-amber-700" />
                                ⏳ Attente Assistante
                              </span>
                              {isAssistante && (
                                <button
                                  type="button"
                                  onClick={() => handleValiderFiche1ParAssistante(fiche)}
                                  className="block w-full text-center px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[10px] shadow-xs transition-all cursor-pointer active:scale-95"
                                  title="Approuver cette fiche opérationnelle"
                                >
                                  Approuver (Assistante)
                                </button>
                              )}
                              {isMagasinier && (
                                <span className="block text-[9px] text-amber-700 font-bold">
                                  En attente • Ne pas sortir stock
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                VALIDÉ
                              </span>
                              {fiche.valideParNom && (
                                <span className="block text-[9px] text-emerald-700 font-bold">
                                  Approuvée: {fiche.valideParNom}
                                </span>
                              )}
                            </div>
                          )}
                          {aPanne && (
                            <span className="block mt-1 text-[9px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                              ⚠️ Panne {panneInfo?.dureeMinutes} min
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleExportPdf(fiche)}
                              title="Télécharger le PDF officiel"
                              className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteFiche(fiche.id)}
                              title="Supprimer"
                              className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* NOTIFICATION TOAST NON BLOQUANTE */}
      {submitToast && (
        <div
          className={`fixed bottom-5 right-5 z-[60] max-w-sm rounded-2xl border shadow-2xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-3 ${
            submitToast.isFiche1
              ? 'bg-amber-950 text-amber-50 border-amber-700'
              : 'bg-emerald-950 text-emerald-50 border-emerald-700'
          }`}
        >
          <CheckCircle2 className={`w-5 h-5 shrink-0 mt-0.5 ${submitToast.isFiche1 ? 'text-amber-400' : 'text-emerald-400'}`} />
          <div className="text-xs leading-snug">
            <p className="font-black">{submitToast.title}</p>
            <p className="opacity-90 mt-0.5">{submitToast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setSubmitToast(null)}
            className="text-white/60 hover:text-white font-bold text-xs ml-1"
            aria-label="Fermer"
          >
            ✕
          </button>
        </div>
      )}

      {/* MODAL DE SAISIE DE NOUVELLE FICHE OPÉRATIONNELLE */}
      {showModalNewFiche && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-700 font-black text-sm shrink-0">
                  {fichesConfig[selectedFicheType]?.stepIndex}
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900">{fichesConfig[selectedFicheType]?.titre}</h3>
                  <p className="text-[11px] text-slate-500">Étape {fichesConfig[selectedFicheType]?.stepIndex} sur 9 — Ordre séquentiel requis</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsSubmittingFiche(false);
                  setShowModalNewFiche(false);
                }}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateFiche} className="space-y-4">
              {/* EN-TÊTE HORODATAGE & AGENTS */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Date *</label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    className="w-full text-xs font-bold p-2 rounded-xl border border-slate-300 bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Heure *</label>
                  <input
                    type="time"
                    value={formHeure}
                    onChange={e => setFormHeure(e.target.value)}
                    className="w-full text-xs font-bold p-2 rounded-xl border border-slate-300 bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Opérateur *</label>
                  <input
                    type="text"
                    value={formAgent}
                    onChange={e => setFormAgent(e.target.value)}
                    className="w-full text-xs font-bold p-2 rounded-xl border border-slate-300 bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Chef Équipe *</label>
                  <input
                    type="text"
                    value={formChefEquipe}
                    onChange={e => setFormChefEquipe(e.target.value)}
                    className="w-full text-xs font-bold p-2 rounded-xl border border-slate-300 bg-white"
                    required
                  />
                </div>
              </div>

              {/* CHAMPS DÉDIÉS SELON L'ÉTAPE */}
              {selectedFicheType === 'FICHE_1_RECEPTION_TRI' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Source Matière / Magasin Stock *</label>
                    <input
                      type="text"
                      value={f1Origine}
                      onChange={e => setF1Origine(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Quantité papier demandée (kg) *</label>
                      <input
                        type="number"
                        min="1"
                        value={f1QuantiteKg}
                        onChange={e => setF1QuantiteKg(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Conformité du lot préparé *</label>
                      <select
                        value={f1Etat}
                        onChange={e => setF1Etat(e.target.value as any)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="SEC">Conforme & Sec (Balles carton recyclé OCC triées)</option>
                        <option value="HUMIDE">Humide (Ajustement consistance pulpeur)</option>
                        <option value="SOUILLE">Lot déclassé / Contrôle magasin requis</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Quantité admise au pulpeur (kg)</label>
                      <input
                        type="number"
                        value={f1QuantiteConformeKg}
                        onChange={e => setF1QuantiteConformeKg(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-emerald-300 bg-emerald-50/50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Écart / Non exploitable (kg)</label>
                      <input
                        type="number"
                        value={f1QuantiteRejeteeKg}
                        onChange={e => setF1QuantiteRejeteeKg(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-rose-300 bg-rose-50/50"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Additifs & réactifs demandés pour le shift</label>
                    <input
                      type="text"
                      value={f1NonConformites}
                      onChange={e => setF1NonConformites(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Visa magasin & Bon de Sortie associé</label>
                    <input
                      type="text"
                      value={f1ActionCorrective}
                      onChange={e => setF1ActionCorrective(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {selectedFicheType === 'FICHE_2_PULPAGE' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Cuve pulpeur *</label>
                      <input
                        type="text"
                        value={f2Cuve}
                        onChange={e => setF2Cuve(e.target.value)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Papier sec introduit (kg) *</label>
                      <input
                        type="number"
                        value={f2QuantitePapierKg}
                        onChange={e => setF2QuantitePapierKg(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Volume d'eau (m³) *</label>
                      <input
                        type="number"
                        step="0.1"
                        value={f2VolumeEauM3}
                        onChange={e => setF2VolumeEauM3(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Eau recyclée réinjectée (m³) *</label>
                      <input
                        type="number"
                        step="0.1"
                        value={f2EauRecupereeM3}
                        onChange={e => setF2EauRecupereeM3(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-indigo-300 bg-indigo-50/50"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Durée pulpage (min) *</label>
                      <input
                        type="number"
                        value={f2DureeMinutes}
                        onChange={e => setF2DureeMinutes(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Additifs dosés *</label>
                    <input
                      type="text"
                      value={f2Additifs}
                      onChange={e => setF2Additifs(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                      required
                    />
                  </div>
                </div>
              )}

              {selectedFicheType === 'FICHE_3_HOMOGENEISATION' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Cuve d’homogénéisation *</label>
                    <input
                      type="text"
                      value={f3HomogCuve}
                      onChange={e => setF3HomogCuve(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Consistance de formage (%) *</label>
                      <input
                        type="number"
                        step="0.1"
                        value={f3ConsistanceFormage}
                        onChange={e => setF3ConsistanceFormage(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Vitesse agitateur</label>
                      <input
                        type="text"
                        value={f3AgitateurVitesse}
                        onChange={e => setF3AgitateurVitesse(e.target.value)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>
                  <div className="p-3 bg-indigo-50/60 rounded-xl border border-indigo-200">
                    <label className="flex items-center gap-2 text-xs font-bold text-indigo-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={f3CribleVibrant}
                        onChange={e => setF3CribleVibrant(e.target.checked)}
                        className="w-4 h-4 text-indigo-600 rounded"
                      />
                      <span>Crible vibrant épurateur actif (élimination des agrafes et plastiques)</span>
                    </label>
                  </div>
                </div>
              )}

              {selectedFicheType === 'FICHE_4_EAU_RECYCLEE' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Niveau bassin (L) *</label>
                      <input
                        type="number"
                        value={f4NiveauBassinL}
                        onChange={e => setF4NiveauBassinL(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Eau réaspirée sous vide (m³) *</label>
                      <input
                        type="number"
                        step="0.1"
                        value={f4EauReaspireeM3}
                        onChange={e => setF4EauReaspireeM3(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Cycle N° (sur 5) *</label>
                      <input
                        type="number"
                        min="1"
                        max="5"
                        value={f4CycleNum}
                        onChange={e => setF4CycleNum(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">État de décantation & clarification</label>
                    <input
                      type="text"
                      value={f4EtatFiltration}
                      onChange={e => setF4EtatFiltration(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {(selectedFicheType === 'FICHE_5_MOULAGE' || selectedFicheType === 'FICHE_3_MOULAGE') && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Machine de moulage *</label>
                      <input
                        type="text"
                        value={f5Machine}
                        onChange={e => setF5Machine(e.target.value)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Pression vide (-0.06 à -0.08 MPa) *</label>
                      <input
                        type="text"
                        value={f5PressionVide}
                        onChange={e => setF5PressionVide(e.target.value)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Cadence horaire (alv/h) *</label>
                      <input
                        type="number"
                        value={f5CadenceHoraire}
                        onChange={e => setF5CadenceHoraire(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Alvéoles moulées totales *</label>
                      <input
                        type="number"
                        value={f5AlveolesMoulees}
                        onChange={e => setF5AlveolesMoulees(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-emerald-300 bg-emerald-50/50"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">État des tamis inox (4 faces)</label>
                    <input
                      type="text"
                      value={f5EtatTamisInox}
                      onChange={e => setF5EtatTamisInox(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {selectedFicheType === 'FICHE_6_DEMOULAGE' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Pression air de soufflage (bar) *</label>
                      <input
                        type="text"
                        value={f6PressionSoufflage}
                        onChange={e => setF6PressionSoufflage(e.target.value)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Alvéoles transférées sur convoyeur *</label>
                      <input
                        type="number"
                        value={f6AlveolesTransferees}
                        onChange={e => setF6AlveolesTransferees(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={f6AlignementConvoyeur}
                        onChange={e => setF6AlignementConvoyeur(e.target.checked)}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <span>Alignement parfait sur convoyeur à mailles (aucun chevauchement)</span>
                    </label>
                  </div>
                </div>
              )}

              {(selectedFicheType === 'FICHE_7_SECHAGE' || selectedFicheType === 'FICHE_4_SECHAGE_QC') && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Séchoir tunnel continu *</label>
                    <input
                      type="text"
                      value={f7Sechoir}
                      onChange={e => setF7Sechoir(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Zone 1 (°C) *</label>
                      <input
                        type="number"
                        value={f7TempZone1}
                        onChange={e => setF7TempZone1(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Zone 2 (°C) *</label>
                      <input
                        type="number"
                        value={f7TempZone2}
                        onChange={e => setF7TempZone2(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Zone 3 (°C) *</label>
                      <input
                        type="number"
                        value={f7TempZone3}
                        onChange={e => setF7TempZone3(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Consommation carburant brûleur</label>
                    <input
                      type="text"
                      value={f7ConsoCarburant}
                      onChange={e => setF7ConsoCarburant(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {selectedFicheType === 'FICHE_8_CONTROLE_QUALITE' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Humidité résiduelle mesurée (%) *</label>
                      <input
                        type="number"
                        step="0.1"
                        value={f8HumiditePourcent}
                        onChange={e => setF8HumiditePourcent(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                      <span className="text-[10px] text-slate-500">Cible nominale : 7% à 9%</span>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Rebuts déclassés (unités) *</label>
                      <input
                        type="number"
                        value={f8AlveolesRebutees}
                        onChange={e => setF8AlveolesRebutees(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-rose-300 bg-rose-50/50"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Test hydrofuge AKD (goutte eau) *</label>
                      <select
                        value={f8TestHydrofugeAKD}
                        onChange={e => setF8TestHydrofugeAKD(e.target.value as any)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="CONFORME">Conforme (Résiste &gt; 30 min sans absorption)</option>
                        <option value="NON_CONFORME">Non conforme (Absorption immédiate)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Test portance (30 œufs / 2 kg) *</label>
                      <select
                        value={f8TestCharge30Oeufs}
                        onChange={e => setF8TestCharge30Oeufs(e.target.value as any)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="CONFORME">Conforme (Rigidité et géométrie intactes)</option>
                        <option value="NON_CONFORME">Non conforme (Affaissement alvéoles)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {(selectedFicheType === 'FICHE_9_CONDITIONNEMENT' || selectedFicheType === 'FICHE_5_CONDITIONNEMENT') && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Fardeaux 100u cerclés *</label>
                      <input
                        type="number"
                        value={f9LotsConditionnes100u}
                        onChange={e => {
                          setF9LotsConditionnes100u(Number(e.target.value));
                          setF9TotalAlveoles(Number(e.target.value) * 100);
                        }}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Total alvéoles *</label>
                      <input
                        type="number"
                        value={f9TotalAlveoles}
                        readOnly
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Palettes constituées *</label>
                      <input
                        type="number"
                        value={f9PalettesConstituees}
                        onChange={e => setF9PalettesConstituees(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Zone de stockage Produits Finis *</label>
                    <input
                      type="text"
                      value={f9ZoneStockage}
                      onChange={e => setF9ZoneStockage(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                      required
                    />
                  </div>
                </div>
              )}

              {(selectedFicheType === 'FICHE_10_NETTOYAGE_CLOTURE' || selectedFicheType === 'FICHE_6_NETTOYAGE_CLOTURE') && (
                <div className="space-y-3">
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={f10LavageHautePressionTamis}
                        onChange={e => setF10LavageHautePressionTamis(e.target.checked)}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <span>Lavage haute pression des toiles inox de moules (décolmatage mailles)</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={f10RincageCuvesCircuit}
                        onChange={e => setF10RincageCuvesCircuit(e.target.checked)}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <span>Rinçage de l'hydrapulpeur, tuyauteries et cuve d’homogénéisation</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={f10CoupureSecurite380V}
                        onChange={e => setF10CoupureSecurite380V(e.target.checked)}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <span>Consignation et coupure de sécurité électrique 380V</span>
                    </label>
                  </div>
                  <div className="p-4 bg-indigo-50/70 rounded-2xl border border-indigo-200 space-y-3">
                    <h5 className="text-xs font-black text-indigo-900 uppercase tracking-wider">
                      Bilan global de fin de cycle (transmis à l'Assistante)
                    </h5>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Alvéoles prêtes PF *</label>
                        <input
                          type="number"
                          value={f10AlveolesPretsPF}
                          onChange={e => setF10AlveolesPretsPF(Number(e.target.value))}
                          className="w-full text-xs font-black p-2 rounded-xl border border-emerald-300 bg-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Non conformes (kg) *</label>
                        <input
                          type="number"
                          value={f10PapierNonConformeKg}
                          onChange={e => setF10PapierNonConformeKg(Number(e.target.value))}
                          className="w-full text-xs font-black p-2 rounded-xl border border-amber-300 bg-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Eau restante (L) *</label>
                        <input
                          type="number"
                          value={f10EauRestanteLitres}
                          onChange={e => setF10EauRestanteLitres(Number(e.target.value))}
                          className="w-full text-xs font-black p-2 rounded-xl border border-blue-300 bg-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Matière restante (kg) *</label>
                        <input
                          type="number"
                          value={f10MatiereRestanteKg}
                          onChange={e => setF10MatiereRestanteKg(Number(e.target.value))}
                          className="w-full text-xs font-black p-2 rounded-xl border border-slate-300 bg-white"
                          required
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Bilan matière du shift</label>
                    <input
                      type="text"
                      value={f10BilanMatiere}
                      onChange={e => setF10BilanMatiere(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Consignes passation de quart</label>
                    <input
                      type="text"
                      value={f10PassationConsignes}
                      onChange={e => setF10PassationConsignes(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {/* DÉCLARATION PANNE EN OPTION */}
              <div className="pt-2 border-t border-slate-200">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={panneSurvenue}
                    onChange={e => setPanneSurvenue(e.target.checked)}
                    className="w-4 h-4 text-rose-600 rounded"
                  />
                  <span className="text-rose-700 font-black">Déclarer un incident / arrêt machine survenu à cette étape</span>
                </label>

                {panneSurvenue && (
                  <div className="mt-3 p-3 bg-rose-50/70 border border-rose-200 rounded-2xl space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-rose-800 mb-1">Heure arrêt *</label>
                        <input
                          type="time"
                          value={panneHeure}
                          onChange={e => setPanneHeure(e.target.value)}
                          className="w-full text-xs p-2 rounded-xl border border-rose-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-rose-800 mb-1">Durée (min) *</label>
                        <input
                          type="number"
                          value={panneDureeMinutes}
                          onChange={e => setPanneDureeMinutes(Number(e.target.value))}
                          className="w-full text-xs font-black p-2 rounded-xl border border-rose-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-rose-800 mb-1">Perte estimée (alv)</label>
                        <input
                          type="number"
                          value={panneImpactAlveoles}
                          onChange={e => setPanneImpactAlveoles(Number(e.target.value))}
                          className="w-full text-xs font-black p-2 rounded-xl border border-rose-300 bg-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-rose-800 mb-1">Cause de l’arrêt</label>
                      <input
                        type="text"
                        placeholder="Ex: Blocage pompe, baisse de tension, surchauffe moteur"
                        value={panneCause}
                        onChange={e => setPanneCause(e.target.value)}
                        className="w-full text-xs p-2 rounded-xl border border-rose-300 bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* BOUTONS D'ACTION */}
              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setIsSubmittingFiche(false);
                    setShowModalNewFiche(false);
                  }}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingFiche}
                  className={`px-5 py-2.5 rounded-xl text-white text-xs font-black shadow-lg flex items-center gap-2 transition-all ${
                    isSubmittingFiche
                      ? 'bg-slate-400 cursor-not-allowed'
                      : selectedFicheType === 'FICHE_1_RECEPTION_TRI'
                      ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-900/30 cursor-pointer active:scale-95'
                      : 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-900/30 cursor-pointer active:scale-95'
                  }`}
                >
                  {isSubmittingFiche ? (
                    <>
                      <Clock className="w-4 h-4 animate-spin" />
                      <span>Envoi en cours...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Enregistrer & Transmettre à l'Assistante</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
