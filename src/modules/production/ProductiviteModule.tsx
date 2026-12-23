import React, { useState, useMemo, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { 
  ProductionShiftRecord, ShiftType, ShiftValidationStatus,
  QualityControlRecord, MachineIncidentRecord, DefautQualiteType, IncidentNatureType,
  MaterialExitRequest, User, DailyFicheType, DailyOperationalSheetRecord
} from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { ExportPdfButton } from '../../components/common/ExportPdfButton';
import { exportProductionPdf, exportFicheJournalierePdf, exportQualityControlPdf, exportMachineIncidentPdf, exportBonSortieProductionPdf } from '../../services/pdfExport';
import { PrintConfirmModal } from '../../components/common/PrintConfirmModal';
import { 
  Gauge, TrendingUp, AlertTriangle, CheckCircle2, Clock, 
  Layers, Zap, Droplets, RefreshCw, Plus, Filter, Factory,
  BarChart3, Activity, Award, ShieldAlert, Check, X, Wrench, Bug, FileText,
  ClipboardList, Power, WashingMachine, ShieldCheck, AlertOctagon, Unlock, BookOpen,
  Calendar, CheckSquare, Search, ArrowRight, Eye, Shield, AlertCircle, Info, ChevronDown,
  Boxes, PackageCheck, Truck, Package, Printer, Download, Lock, Calculator, Target, CheckCheck
} from 'lucide-react';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, 
  CartesianGrid, Tooltip, Legend, LineChart, Line, PieChart, Pie, Cell
} from 'recharts';
import { ProcedureDemarrageSection } from './ProcedureDemarrageSection';
import { FichesOperationnellesSection } from './FichesOperationnellesSection';
import { AuditControleOperationnelSection } from './AuditControleOperationnelSection';
import { StrategiePerformanceSection } from './StrategiePerformanceSection';
import {
  isBlockingProductionAlert,
  marquerAlerteEnCours,
  marquerAlerteTraitee
} from '../../utils/productionAlerts';

interface ProductiviteModuleProps {
  currentUser?: User | null;
}

export const ProductiviteModule: React.FC<ProductiviteModuleProps> = ({ currentUser }) => {
  const { currentTheme } = useTheme();
  const isChefProduction = currentUser?.role === 'RESPONSABLE_PRODUCTION';
  const isAuditeur = currentUser?.role === 'CONTROLEUR_AUDITEUR';
  // STRICT : Seule l'Assistante valide les Expressions des Besoins
  const isAssistante = currentUser?.role === 'ASSISTANTE';

  // ── Données Dexie réactives ─────────────────────────────────────────
  const shifts = useLiveQuery(() => db.productionShifts.orderBy('date').reverse().toArray()) || [];
  const products = useLiveQuery(() => db.alveoleProducts.toArray()) || [];
  const qualityControls = useLiveQuery(() => db.qualityControls.orderBy('date').reverse().toArray()) || [];
  const machineIncidents = useLiveQuery(() => db.machineIncidents.orderBy('date').reverse().toArray()) || [];
  const factorySettingsList = useLiveQuery(() => db.factorySettings.toArray()) || [];
  const factorySettings = factorySettingsList[0];
  const stockMovements = useLiveQuery(() => db.stockMovements.orderBy('date').reverse().limit(40).toArray()) || [];
  const dailyOperationalSheets = useLiveQuery(() => db.dailyOperationalSheets.orderBy('date').reverse().toArray()) || [];
  const allNotifications = useLiveQuery(() => db.notifications.toArray()) || [];
  const alertesBloquantes = useMemo(
    () => allNotifications.filter(isBlockingProductionAlert),
    [allNotifications]
  );
  const verifierBlocageAlerte = (): boolean => {
    if (alertesBloquantes.length > 0) {
      alert(
        `🚨 PRODUCTION BLOQUÉE (${alertesBloquantes.length} alerte(s) active(s)) :\n\n` +
        `Tout le processus opérationnel est suspendu tant que l'alerte n'a pas été clôturée par le bouton « Traiter » dans « Annonces & Alertes » (ou ci-dessus).\n\n` +
        `L'option « En cours de traitement » maintient le blocage jusqu'au traitement complet.`
      );
      return true;
    }
    return false;
  };

  // ── Navigation entre onglets du Module 2 (Ordonnée selon la Procédure Obligatoire) ───
  type TabType = 
    | 'PROCEDURE_DEMARRAGE'
    | 'EXPRESSION_BESOINS'
    | 'FICHES_JOURNALIERES'
    | 'AUDIT_CONTROLE_OP'
    | 'STRATEGIE_PERFORMANCE'
    | 'SUIVI_JOURNALIER'
    | 'PRODUITS_FINIS'
    | 'QUALITE_DEFAUTS'
    | 'INCIDENTS_ARRETS'
    | 'INDICATEURS_AUTO'
    | 'CHECKLISTS_A21'
    | 'MAINTENANCE_PREV'
    | 'GUIDE_UTILISATION';

  const [activeTab, setActiveTab] = useState<TabType>('PROCEDURE_DEMARRAGE');

  // Protection : redirection si le chef de production tente d'accéder aux primes financières
  useEffect(() => {
    if (isChefProduction && activeTab === 'STRATEGIE_PERFORMANCE') {
      setActiveTab('PROCEDURE_DEMARRAGE');
    }
  }, [isChefProduction, activeTab]);

  const startupChecklists = useLiveQuery(() => db.startupChecklists.orderBy('date').reverse().toArray()) || [];
  const materialExitRequests = useLiveQuery(() => db.materialExitRequests.orderBy('date').reverse().toArray()) || [];

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  // Numéro du cycle de production actif pour aujourd'hui (synchronisé via factorySettings)
  const activeCycle =
    factorySettings?.productionCycleDate === todayStr
      ? Math.max(1, factorySettings.productionCycleNumber || 1)
      : 1;

  const checklistAujourdhui = useMemo(() => {
    return startupChecklists.find(c => c.date === todayStr && c.statutValidation === 'VALIDE');
  }, [startupChecklists, todayStr]);

  // ── Modal & État Expression des Besoins (Étape 2) ──
  const [showExpressionModal, setShowExpressionModal] = useState(false);
  const [pendingPrintDemande, setPendingPrintDemande] = useState<MaterialExitRequest | null>(null);
  const [expressionForm, setExpressionForm] = useState({
    categorie: 'MATIERE_PREMIERE' as 'MATIERE_PREMIERE' | 'ADDITIF',
    mpId: 'mp-occ-01',
    mpNom: 'Balles Cartons Recyclés OCC 100%',
    quantiteKgDemandee: 1500,
    unite: 'Kg',
    destinationLigne: 'Hydrapulpeur Shuliy (Alimentation continue)',
    shift: 'SHIFT_UNIQUE_JOURNEE' as ShiftType,
    demandeurNom: 'Chef d\'Équipe Production Usine',
    motifBesoins: 'Expression de besoin matière première pour shift unique journalier (Objectif 11 900 alvéoles)'
  });

  // ── Fiche Opérationnelle & Calcul Automatique des Besoins (Formules Client) ──
  const [fopNiveauEauRecyclee, setFopNiveauEauRecyclee] = useState<number>(2500);
  const [fopUniteEau, setFopUniteEau] = useState<'Litres' | 'm³'>('Litres');
  const [fopObjectifJour, setFopObjectifJour] = useState<number>(11900);
  const [fopEauRequise1700, setFopEauRequise1700] = useState<number>(1500); // 1 500 L pour 1 700 alvéoles

  // Synchronisation avec le relevé de la checklist du jour
  useEffect(() => {
    if (checklistAujourdhui?.releveEauRecyclee?.niveauEnLitres) {
      setFopNiveauEauRecyclee(checklistAujourdhui.releveEauRecyclee.niveauEnLitres);
      setFopUniteEau('Litres');
    }
  }, [checklistAujourdhui]);

  // 9 étapes séquentielles EXACTES du cahier client (après validation de l'Expression des Besoins Partie 2)
  const [etapesProcess, setEtapesProcess] = useState([
    { num: 1, nom: 'Le pulpage', desc: "Délayage papier sec, eau et additifs dans l'hydropulpeur 5m³", statut: 'A_FAIRE' as 'A_FAIRE' | 'EN_COURS' | 'VALIDE', heure: '' },
    { num: 2, nom: "L'homogénéisation", desc: "Crible vibrant, brassage cuve d'homogénéisation et dilution", statut: 'A_FAIRE' as 'A_FAIRE' | 'EN_COURS' | 'VALIDE', heure: '' },
    { num: 3, nom: 'Le moulage', desc: 'Mouleuse rotative Shuliy, aspiration vide et formage 4 faces', statut: 'A_FAIRE' as 'A_FAIRE' | 'EN_COURS' | 'VALIDE', heure: '' },
    { num: 4, nom: 'Qualité sortie moulage', desc: 'Contrôle visuel, intégrité des pointes et transfert séchoir', statut: 'A_FAIRE' as 'A_FAIRE' | 'EN_COURS' | 'VALIDE', heure: '' },
    { num: 5, nom: 'Niveau eau recyclée', desc: 'Relevé bassin collecteur pour préparer la prochaine production', statut: 'A_FAIRE' as 'A_FAIRE' | 'EN_COURS' | 'VALIDE', heure: '' },
    { num: 6, nom: 'Le séchage', desc: 'Tunnel thermique multi-zones (120°C - 160°C) et brûleur', statut: 'A_FAIRE' as 'A_FAIRE' | 'EN_COURS' | 'VALIDE', heure: '' },
    { num: 7, nom: 'Qualité sortie séchage', desc: 'Humidité (7-9%), test AKD, rigidité et recyclage rebuts', statut: 'A_FAIRE' as 'A_FAIRE' | 'EN_COURS' | 'VALIDE', heure: '' },
    { num: 8, nom: 'Le conditionnement', desc: 'Empilage en fardeaux de 100 unités, cerclage et étiquetage', statut: 'A_FAIRE' as 'A_FAIRE' | 'EN_COURS' | 'VALIDE', heure: '' },
    { num: 9, nom: 'Le Stockage', desc: 'Entrée Stock Produits Finis, bilan de fin de cycle et clôture', statut: 'A_FAIRE' as 'A_FAIRE' | 'EN_COURS' | 'VALIDE', heure: '' }
  ]);

  // Fiche ciblée lors de la redirection depuis la timeline des étapes
  const [requestedFicheType, setRequestedFicheType] = useState<DailyFicheType | null>(null);

  // Correspondance officielle entre les 9 étapes du client et les fiches opérationnelles
  const ETAPE_FICHE_MAP: Record<number, { typeFiche: DailyFicheType; labelFiche: string }> = {
    1: { typeFiche: 'FICHE_2_PULPAGE', labelFiche: 'Étape 1 (Le pulpage)' },
    2: { typeFiche: 'FICHE_3_HOMOGENEISATION', labelFiche: "Étape 2 (L'homogénéisation)" },
    3: { typeFiche: 'FICHE_5_MOULAGE', labelFiche: 'Étape 3 (Le moulage)' },
    4: { typeFiche: 'FICHE_6_DEMOULAGE', labelFiche: 'Étape 4 (Qualité sortie moulage)' },
    5: { typeFiche: 'FICHE_4_EAU_RECYCLEE', labelFiche: 'Étape 5 (Niveau eau recyclée)' },
    6: { typeFiche: 'FICHE_7_SECHAGE', labelFiche: 'Étape 6 (Le séchage)' },
    7: { typeFiche: 'FICHE_8_CONTROLE_QUALITE', labelFiche: 'Étape 7 (Qualité sortie séchage)' },
    8: { typeFiche: 'FICHE_9_CONDITIONNEMENT', labelFiche: 'Étape 8 (Le conditionnement)' },
    9: { typeFiche: 'FICHE_10_NETTOYAGE_CLOTURE', labelFiche: 'Étape 9 (Le Stockage)' }
  };

  // Synchronisation automatique des 9 étapes avec les Fiches Opérationnelles du CYCLE ACTIF
  useEffect(() => {
    setEtapesProcess(prev => prev.map(et => {
      const mapping = ETAPE_FICHE_MAP[et.num];
      if (!mapping) return et;

      // Recherche de la fiche correspondante du jour ET du cycle actif
      const fiche = dailyOperationalSheets.find(f =>
        f.date === todayStr &&
        (f.cycleNumber || 1) === activeCycle &&
        (f.typeFiche === mapping.typeFiche ||
         (mapping.typeFiche === 'FICHE_5_MOULAGE' && f.typeFiche === 'FICHE_3_MOULAGE') ||
         (mapping.typeFiche === 'FICHE_7_SECHAGE' && f.typeFiche === 'FICHE_4_SECHAGE_QC') ||
         (mapping.typeFiche === 'FICHE_9_CONDITIONNEMENT' && f.typeFiche === 'FICHE_5_CONDITIONNEMENT') ||
         (mapping.typeFiche === 'FICHE_10_NETTOYAGE_CLOTURE' && f.typeFiche === 'FICHE_6_NETTOYAGE_CLOTURE'))
      );

      if (fiche && fiche.statutValidation === 'VALIDE') {
        return { ...et, statut: 'VALIDE', heure: fiche.heureValidation || fiche.heure || et.heure };
      }

      if (fiche && fiche.statutValidation === 'EN_ATTENTE_VALIDATION') {
        return { ...et, statut: 'EN_COURS', heure: fiche.heure || et.heure };
      }

      // Étape 1 (Le pulpage) passe EN_COURS dès que l'Expression des Besoins (P2) est validée par l'Assistante
      if (et.num === 1) {
        const reqValidee = materialExitRequests.some(
          r => r.date === todayStr && (r.cycleNumber || 1) === activeCycle && (r.statut === 'VALIDEE_ASSISTANTE' || r.statut === 'APPROUVEE_DESTOCKEE')
        );
        if (reqValidee) {
          return { ...et, statut: 'EN_COURS', heure: '' };
        }
      }

      return { ...et, statut: 'A_FAIRE', heure: '' };
    }));
  }, [dailyOperationalSheets, materialExitRequests, todayStr, activeCycle]);

  // Gestion du clic sur une étape (RÈGLE CLIENT STRICTE : LE CHEF DE PROD NE PEUT PAS DOUBLE-CLIQUER POUR VALIDER)
  const handleToggleEtape = async (etapeNum: number) => {
    if (verifierBlocageAlerte()) return;
    const timeNow = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const etape = etapesProcess.find(e => e.num === etapeNum);
    if (!etape) return;

    // 1. Si déjà validée officiellement : ne pas annuler
    if (etape.statut === 'VALIDE') {
      alert(`✅ ÉTAPE ${etapeNum} DÉJÀ VALIDÉE :\n\nL'étape « ${etape.nom} » a été officiellement consignée et validée à ${etape.heure || 'l’horodatage de shift'}.`);
      return;
    }

    // 2. Vérification de l'ordre séquentiel obligatoire : l'étape précédente doit être VALIDE
    if (etapeNum > 1) {
      const etapePrec = etapesProcess.find(e => e.num === etapeNum - 1);
      if (!etapePrec || etapePrec.statut !== 'VALIDE') {
        alert(`⚠️ ORDRE SÉQUENTIEL OBLIGATOIRE (DIRECTIVES CLIENT) :\n\nVous ne pouvez pas démarrer l'Étape ${etapeNum} (« ${etape.nom} ») tant que l'Étape ${etapeNum - 1} (« ${etapePrec?.nom} ») n'est pas COMPLÈTEMENT VALIDÉE.`);
        return;
      }
    }

    // 3. Premier clic : de 'A_FAIRE' vers 'EN_COURS'
    if (etape.statut === 'A_FAIRE') {
      setEtapesProcess(prev => prev.map(e => e.num === etapeNum ? { ...e, statut: 'EN_COURS', heure: timeNow } : e));
      return;
    }

    // 4. Deuxième clic sur 'EN_COURS' : LE CHEF DE PRODUCTION NE PEUT PAS VALIDER TOUT SEUL
    if (etape.statut === 'EN_COURS') {
      // Cas Étape 1 : Expression des Besoins (Validation réservée à l'Assistante)
      if (etapeNum === 1) {
        if (isAssistante) {
          if (confirm(`Confirmez-vous en tant qu'Assistante la validation officielle de l'Étape 1 (Expression des Besoins) ?`)) {
            const now = new Date();
            const dateStr = now.toISOString().slice(0, 10);
            const assistanteNom = currentUser?.name || 'Assistante';

            // 1. Valider la Fiche 1 du jour en DB
            const fiches1 = await db.dailyOperationalSheets
              .filter(f => f.date === todayStr && f.typeFiche === 'FICHE_1_RECEPTION_TRI')
              .toArray();
            for (const f1 of fiches1) {
              await db.dailyOperationalSheets.update(f1.id, {
                statutValidation: 'VALIDE',
                dateValidation: dateStr,
                heureValidation: timeNow,
                valideParRole: 'ASSISTANTE',
                valideParNom: assistanteNom
              });
            }

            // 2. Valider toutes les demandes d'expression des besoins en attente du jour
            const pendingReqs = await db.materialExitRequests
              .filter(r => r.date === todayStr && (r.statut === 'EN_ATTENTE_AUTORISATION' || r.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE'))
              .toArray();
            for (const req of pendingReqs) {
              await db.materialExitRequests.update(req.id, {
                statut: 'VALIDEE_ASSISTANTE',
                valideeParAssistante: assistanteNom,
                dateValidationAssistante: dateStr,
                heureValidationAssistante: timeNow,
                commentaireAssistante: `Validée par l'Assistante depuis le suivi des étapes.`
              });
            }

            // 3. Notifier le Magasinier
            await db.notifications.add({
              id: `notif-mag-etape1-${Date.now()}`,
              type: 'stock',
              title: `✅ Expression des Besoins VALIDÉE par l'Assistante`,
              message: `${assistanteNom} a validé l'Expression des Besoins du ${todayStr}. Vous pouvez procéder à la sortie physique des matières.`,
              date: now.toISOString(),
              isRead: false
            });

            setEtapesProcess(prev => prev.map(e => e.num === 1 ? { ...e, statut: 'VALIDE', heure: timeNow } : e));
            alert(`✅ Étape 1 (Expression des Besoins) validée par l'Assistante !\nLa Fiche 2 (Pulpage) est débloquée et le Magasinier est autorisé à déstocker.`);
          }
        } else {
          alert(`⏳ VALIDATION RÉSERVÉE À L'ASSISTANTE :\n\nConformément au protocole d'usine de BS ALVÉOLES DU SÉNÉGAL SARL, le Chef de Production renseigne ses besoins mais NE PEUT PAS valider lui-même l'Étape 1.\n\nL'Assistante de direction doit valider l'expression de besoins pour autoriser le déstockage magasinier et permettre l'étape suivante.`);
        }
        return;
      }

      // Cas Étapes 2 à 10 : Fiches opérationnelles obligatoires
      const mapping = ETAPE_FICHE_MAP[etapeNum];
      const ficheExistante = dailyOperationalSheets.find(f => 
        f.date === todayStr && 
        (f.typeFiche === mapping.typeFiche ||
         (mapping.typeFiche === 'FICHE_5_MOULAGE' && f.typeFiche === 'FICHE_3_MOULAGE') ||
         (mapping.typeFiche === 'FICHE_7_SECHAGE' && f.typeFiche === 'FICHE_4_SECHAGE_QC') ||
         (mapping.typeFiche === 'FICHE_9_CONDITIONNEMENT' && f.typeFiche === 'FICHE_5_CONDITIONNEMENT') ||
         (mapping.typeFiche === 'FICHE_10_NETTOYAGE_CLOTURE' && f.typeFiche === 'FICHE_6_NETTOYAGE_CLOTURE'))
      );

      if (ficheExistante && ficheExistante.statutValidation === 'VALIDE') {
        // La fiche a été validée dans le sous-menu 3
        setEtapesProcess(prev => prev.map(e => e.num === etapeNum ? { ...e, statut: 'VALIDE', heure: ficheExistante.heureValidation || ficheExistante.heure || timeNow } : e));
      } else {
        // Interdiction d'auto-validation par simple clic : obligation de remplir la fiche opérationnelle
        const allerFiche = confirm(`📋 FICHE OPÉRATIONNELLE TECHNIQUE REQUISE (DIRECTIVES CLIENT) :\n\nPour valider officiellement l'Étape ${etapeNum} (« ${etape.nom} »), les paramètres industriels réels doivent être consignés dans la ${mapping.labelFiche}.\n\nLe Chef de Production ne peut pas accomplir cette étape d'un simple double clic sans enregistrer la fiche de contrôle correspondante.\n\nSouhaitez-vous ouvrir la ${mapping.labelFiche} dans le sous-menu 3 ?`);
        if (allerFiche) {
          setRequestedFicheType(mapping.typeFiche);
          setActiveTab('FICHES_JOURNALIERES');
        }
      }
    }
  };

  // ── Maintenance Préventive : Compteurs d'heures machines (synchronisés via Dexie/Backend) ──
  const [heuresMoules, setHeuresMoules] = useState<number>(() => {
    const saved = localStorage.getItem('bs_heures_moules');
    return saved ? Number(saved) : 0;
  });
  const [heuresTamis, setHeuresTamis] = useState<number>(() => {
    const saved = localStorage.getItem('bs_heures_tamis');
    return saved ? Number(saved) : 0;
  });

  // Synchronisation automatique depuis factorySettings (multi-postes)
  useEffect(() => {
    if (typeof factorySettings?.heuresMoules === 'number') {
      setHeuresMoules(factorySettings.heuresMoules);
      localStorage.setItem('bs_heures_moules', String(factorySettings.heuresMoules));
    }
    if (typeof factorySettings?.heuresTamis === 'number') {
      setHeuresTamis(factorySettings.heuresTamis);
      localStorage.setItem('bs_heures_tamis', String(factorySettings.heuresTamis));
    }
  }, [factorySettings?.heuresMoules, factorySettings?.heuresTamis]);

  const updateMaintenanceCounter = async (field: 'heuresMoules' | 'heuresTamis', value: number) => {
    const safeVal = Math.max(0, Number(value) || 0);
    if (field === 'heuresMoules') {
      setHeuresMoules(safeVal);
      localStorage.setItem('bs_heures_moules', String(safeVal));
    } else {
      setHeuresTamis(safeVal);
      localStorage.setItem('bs_heures_tamis', String(safeVal));
    }
    if (factorySettings?.id) {
      try {
        await db.factorySettings.update(factorySettings.id, { [field]: safeVal });
      } catch (err) {
        console.warn('Sync compteur maintenance:', err);
      }
    }
  };
  const [checklistDimanche, setChecklistDimanche] = useState<Record<string, boolean>>({
    graissageRoulements: false,
    nettoyageBusePate: false,
    detartrageBruleur: false,
    controleGrilesVacuum: false,
    verificationCourrois: false,
    vidangeCircuitEau: false,
    controlePressingOrganes: false,
    signatureChefEquipe: false,
  });
  const [maintenanceNotes, setMaintenanceNotes] = useState('');

  // ── Paramètres industriels de référence (1 Shift de 8h avec 1h de pause • Lundi au Samedi) ────
  const CADENCE_NOMINALE = factorySettings?.cadenceNominale || 2000; // 2 000 alvéoles/h
  const TAUX_RENDEMENT_CIBLE = factorySettings?.tauxRendementRetenu || 85; // 85%
  const CADENCE_REELLE_CIBLE = factorySettings?.cadenceReelleCible || 1700; // 1 700 alvéoles/h
  // Organisation usine : 1 Seul Shift de 8h avec 1h de pause du Lundi au Samedi (6j/semaine)
  const DUREE_SHIFT_BRUTE = 8; // 8 heures de présence totale
  const PAUSE_SHIFT_HEURES = 1; // 1 heure de pause obligatoire
  const HEURES_MACHINE_NETTES = DUREE_SHIFT_BRUTE - PAUSE_SHIFT_HEURES; // 7 heures nettes de travail machine
  const HEURES_SHIFT_REF = HEURES_MACHINE_NETTES; // 7 heures nettes de production par jour
  const RENDEMENT_MATIERE_REF = factorySettings?.rendementMatiereAlvParKg || 35; // 35 alv/kg
  const CIBLE_JOUR = CADENCE_REELLE_CIBLE * HEURES_MACHINE_NETTES; // 1 700 * 7 = 11 900 alvéoles/jour
  const CIBLE_SEMAINE = CIBLE_JOUR * 6; // 6 jours du lundi au samedi = 71 400 alvéoles/semaine
  const CIBLE_MOIS = CIBLE_JOUR * (factorySettings?.joursProductionParMois || 26); // 26 jours = 309 400 alvéoles/mois

  // ── Filtres de liste ────────────────────────────────────────────────
  const [selectedShiftFilter, setSelectedShiftFilter] = useState<string>('TOUS');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('TOUS');

  // ── Modals d'actions ────────────────────────────────────────────────
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [showQCModal, setShowQCModal] = useState(false);
  const [showIncidentModal, setShowIncidentModal] = useState(false);
  const [viewingShift, setViewingShift] = useState<ProductionShiftRecord | null>(null);

  // ── Formulaire Nouvelle Fiche de Production Journalière (CDC 5.1 & 5.2) ──
  const [newShift, setNewShift] = useState<{
    date: string;
    shift: ShiftType;
    ligneProduction: string;
    responsableShift: string;
    produitId: string;
    heureDemarrage: string;
    heureArret: string;
    heuresPlanifiees: number;
    heuresPause: number;
    heuresArret: number;
    natureArret: string;
    motifArret: string;
    quantiteTotaleFabriquee: number;
    quantiteConforme: number;
    quantiteNonConforme: number;
    quantiteMiseEnRebut: number;
    quantiteReutilisable: number;
    papierCartonConsommeKg: number;
    observations: string;
    derogationAccordee: boolean;
    motifDerogation: string;
  }>({
    date: todayStr,
    shift: 'SHIFT_UNIQUE_JOURNEE',
    ligneProduction: 'Ligne Unique - Chaîne Shuliy Machinery 4 Faces (3 000 alv/h max)',
    responsableShift: 'Amadou Bâ (Responsable de Production)',
    produitId: products[0]?.id || 'prod-alv-30-std',
    heureDemarrage: '08:00',
    heureArret: '17:00',
    heuresPlanifiees: 8,
    heuresPause: 1,
    heuresArret: 0,
    natureArret: 'AUCUN',
    motifArret: '',
    quantiteTotaleFabriquee: 11900,
    quantiteConforme: 11550,
    quantiteNonConforme: 350,
    quantiteMiseEnRebut: 350,
    quantiteReutilisable: 0,
    papierCartonConsommeKg: 340,
    observations: 'Shift Unique 8h (Pause 1h - Lundi au Samedi). Équipe Unique & Ligne Unique Shuliy.',
    derogationAccordee: false,
    motifDerogation: ''
  });

  const [formError, setFormError] = useState<string | null>(null);

  // Détection automatique des arrêts/incidents déclarés le jour même pour le Shift Unique (8h)
  const incidentsDuJour = useMemo(() => {
    return machineIncidents.filter(inc => inc.date === newShift.date);
  }, [machineIncidents, newShift.date]);

  const totalHeuresArretDuJour = useMemo(() => {
    return Number(incidentsDuJour.reduce((acc, inc) => acc + (inc.dureeArretHeures || (inc.dureeArretMinutes / 60) || 0), 0).toFixed(2));
  }, [incidentsDuJour]);

  const handleImportDayIncidents = () => {
    if (incidentsDuJour.length === 0) return;
    const total = totalHeuresArretDuJour;
    const motifs = incidentsDuJour.map(inc => `${inc.equipementConcerne}: ${inc.causeIdentifiee || inc.natureIncident} (${inc.dureeArretMinutes} min)`).join('; ');
    setNewShift(prev => ({
      ...prev,
      heuresArret: total,
      motifArret: motifs
    }));
  };

  // Export CSV complet de tous les relevés de production (CDC & Contrôle de gestion)
  const exportShiftsToCsv = () => {
    if (shifts.length === 0) return;
    const headers = [
      'N° Rapport',
      'Date',
      'Organisation Shift',
      'Responsable / Quart',
      'Heures Planifiees',
      'Pause (Heures)',
      'Heures Effectives Nettes',
      'Heures Arret',
      'Motif Arret',
      'Total Fabrique',
      'Conformes (Alveoles)',
      'Fardeaux (100)',
      'Non Conformes',
      'Mise en Rebut',
      'Reutilisable',
      'Taux Rebut (%)',
      'Papier Consomme (Kg)',
      'Rendement Matiere (Alv/Kg)',
      'Cadence Reelle (Alv/h)',
      'Disponibilite (%)',
      'Performance (%)',
      'Qualite (%)',
      'TRS OEE (%)',
      'Statut Validation',
      'Valide Par',
      'Date Validation'
    ];

    const rows = shifts.map(s => [
      s.numeroRapport || s.id,
      s.date,
      'Shift Unique 8h (Pause 1h - 6j/7)',
      `"${(s.responsableShift || 'Équipe Unique').replace(/"/g, '""')}"`,
      s.heuresPlanifiees || 8,
      s.heuresPause ?? 1,
      s.heuresFonctionnement,
      s.heuresArret || 0,
      `"${(s.motifArret || '').replace(/"/g, '""')}"`,
      s.quantiteTotaleFabriquee || s.alvéolesConformes,
      s.alvéolesConformes,
      s.fardeauxEmballes || Math.floor(s.alvéolesConformes / 100),
      s.quantiteNonConforme || 0,
      s.quantiteMiseEnRebut || 0,
      s.quantiteReutilisable || 0,
      s.rebutsPourcentage || 0,
      s.papierCartonConsommeKg || 0,
      s.rendementMatiereAlvParKg || (s.alvéolesConformes / (s.papierCartonConsommeKg || 1)).toFixed(1),
      s.cadenceHoraireReelle,
      s.tauxDisponibilite,
      s.tauxPerformance,
      s.tauxQualite,
      s.trsOEE,
      s.statutValidation || 'VALIDE',
      `"${(s.validePar || '').replace(/"/g, '""')}"`,
      s.dateValidation || ''
    ]);

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `releves_production_bs_distribution_${todayStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Calculs dynamiques : 8h présence totale - 1h de pause obligatoire - arrêts machines imprévus
  const shiftHeuresMachineDispo = Math.max(0, (newShift.heuresPlanifiees || 8) - (newShift.heuresPause || 1));
  const shiftHeuresFonc = Math.max(0.1, Number((shiftHeuresMachineDispo - (newShift.heuresArret || 0)).toFixed(2)));
  const shiftProductionTheoriqueAttendue = Math.round(CADENCE_REELLE_CIBLE * shiftHeuresFonc);
  
  // Règle de cohérence 5.2 : Production totale = Conforme + Non conforme
  const sommeConformeNonConforme = (Number(newShift.quantiteConforme) || 0) + (Number(newShift.quantiteNonConforme) || 0);
  const isCoherenceQuantites = Number(newShift.quantiteTotaleFabriquee) === sommeConformeNonConforme;
  const isConformeInferieurTotal = (Number(newShift.quantiteConforme) || 0) <= (Number(newShift.quantiteTotaleFabriquee) || 0);
  const sommeRebutsReutilisable = (Number(newShift.quantiteMiseEnRebut) || 0) + (Number(newShift.quantiteReutilisable) || 0);
  const isCoherenceNonConforme = Number(newShift.quantiteNonConforme) === sommeRebutsReutilisable;

  const formTauxRebut = (Number(newShift.quantiteTotaleFabriquee) || 0) > 0
    ? Number((((Number(newShift.quantiteNonConforme) || 0) / (Number(newShift.quantiteTotaleFabriquee) || 1)) * 100).toFixed(2))
    : 0;

  const formStatutRebut: 'VERT' | 'ORANGE' | 'ROUGE' = 
    formTauxRebut <= 3 ? 'VERT' : formTauxRebut <= 5 ? 'ORANGE' : 'ROUGE';

  const formCadenceReelle = shiftHeuresFonc > 0
    ? Math.round((Number(newShift.quantiteTotaleFabriquee) || 0) / shiftHeuresFonc)
    : 0;

  const formRendementMatiere = (Number(newShift.papierCartonConsommeKg) || 0) > 0
    ? Number(((Number(newShift.quantiteTotaleFabriquee) || 0) / (Number(newShift.papierCartonConsommeKg) || 1)).toFixed(1))
    : 0;

  // Jeux d'essai CDC adaptés au Shift Unique 8h (avec 1h de pause = 7h nettes)
  const applyScenarioTest1 = () => {
    setNewShift(prev => ({
      ...prev,
      heuresPlanifiees: 8,
      heuresPause: 1,
      heuresArret: 0,
      quantiteTotaleFabriquee: 11900,
      quantiteConforme: 11550,
      quantiteNonConforme: 350,
      quantiteMiseEnRebut: 350,
      quantiteReutilisable: 0,
      papierCartonConsommeKg: 340,
      observations: 'Scénario Test 1 : Shift unique 8h (1h pause). 11 900 totaux (7h x 1 700 alv/h), 11 550 conformes, 350 rebuts (Taux: 2.94% - Vert).'
    }));
    setFormError(null);
  };

  const applyScenarioTest2 = () => {
    setNewShift(prev => ({
      ...prev,
      heuresPlanifiees: 8,
      heuresPause: 1,
      heuresArret: 0.5,
      motifArret: 'Nettoyage buses séchoir (30 min)',
      quantiteTotaleFabriquee: 11050,
      quantiteConforme: 10150,
      quantiteNonConforme: 900,
      quantiteMiseEnRebut: 900,
      quantiteReutilisable: 0,
      papierCartonConsommeKg: 325,
      observations: 'Scénario Test 2 : 6.5h effectives. Rebut critique 8.14% (> 5% Rouge). Dérive séchoir tunnel.'
    }));
    setFormError(null);
  };

  // ── Sauvegarde et cycle de validation (CDC 5.1 & 5.2) ──────────────
  const handleSaveShift = async (targetStatus: 'BROUILLON' | 'SOUMIS_VALIDATION' | 'VALIDE') => {
    if (isAuditeur) {
      alert('Mode lecture seule : le Contrôleur / Auditeur ne peut pas modifier ou valider les données de production.');
      return;
    }
    if (verifierBlocageAlerte()) return;
    setFormError(null);

    const total = Number(newShift.quantiteTotaleFabriquee) || 0;
    const conforme = Number(newShift.quantiteConforme) || 0;
    const nonConforme = Number(newShift.quantiteNonConforme) || 0;
    const papierKg = Number(newShift.papierCartonConsommeKg) || Math.round(total / 35);

    // Contrôles de cohérence stricts (CDC Section 5.2)
    if (targetStatus === 'VALIDE' || targetStatus === 'SOUMIS_VALIDATION') {
      if (total <= 0) {
        setFormError('La quantité totale fabriquée doit être supérieure à 0.');
        return;
      }
      if (conforme > total) {
        setFormError(`La quantité conforme (${conforme}) ne peut pas dépasser la quantité totale fabriquée (${total}).`);
        return;
      }
      if (total !== (conforme + nonConforme) && !newShift.derogationAccordee) {
        setFormError(`Incohérence des quantités : Total (${total}) ≠ Conforme (${conforme}) + Non Conforme (${nonConforme}). Cochez Dérogation avec motif si autorisé.`);
        return;
      }
      if (newShift.derogationAccordee && !newShift.motifDerogation.trim()) {
        setFormError('Un motif de dérogation détaillé est strictement obligatoire avant validation (Section 5.2 du CDC).');
        return;
      }
    }

    const reportId = `RAP-PROD-${newShift.date.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
    const prod = products.find(p => p.id === newShift.produitId) || products[0];
    const fardeaux = Math.floor(conforme / (prod?.quantiteParFardeau || 100));
    const cadenceReelle = Math.round(total / shiftHeuresFonc);
    const dispo = Number(((shiftHeuresFonc / (shiftHeuresMachineDispo || 7)) * 100).toFixed(1));
    const perf = Number(((cadenceReelle / CADENCE_REELLE_CIBLE) * 100).toFixed(1));
    const qualite = Number(((conforme / (total || 1)) * 100).toFixed(1));
    const trs = Number(((dispo * perf * qualite) / 10000).toFixed(1));
    const rebutsKg = Number(((nonConforme * 68) / 1000).toFixed(1));

    let statutQC: 'CONFORME' | 'SOUS_SURVEILLANCE' | 'NON_CONFORME' = 'CONFORME';
    if (formStatutRebut === 'ORANGE') statutQC = 'SOUS_SURVEILLANCE';
    if (formStatutRebut === 'ROUGE') statutQC = 'NON_CONFORME';

    const record: ProductionShiftRecord = {
      id: reportId,
      numeroRapport: reportId,
      date: newShift.date,
      shift: newShift.shift,
      ligneProduction: newShift.ligneProduction,
      responsableShift: newShift.responsableShift,
      produitId: prod?.id || 'prod-alv-30-std',
      produitNom: prod?.nom || 'Plateau 30 Œufs',
      heureDemarrage: newShift.heureDemarrage,
      heureArret: newShift.heureArret,
      heuresPlanifiees: newShift.heuresPlanifiees,
      heuresPause: newShift.heuresPause,
      heuresFonctionnement: shiftHeuresFonc,
      heuresArret: Number(newShift.heuresArret) || 0,
      motifArret: newShift.motifArret,
      cadenceTheorique: CADENCE_NOMINALE,
      cadenceCible: CADENCE_REELLE_CIBLE,
      tauxRendementCible: TAUX_RENDEMENT_CIBLE,
      quantiteTheoriqueAttendue: shiftProductionTheoriqueAttendue,
      quantiteTotaleFabriquee: total,
      alvéolesConformes: conforme,
      quantiteNonConforme: nonConforme,
      quantiteMiseEnRebut: Number(newShift.quantiteMiseEnRebut) || 0,
      quantiteReutilisable: Number(newShift.quantiteReutilisable) || 0,
      fardeauxEmballes: fardeaux,
      rebutsKilos: rebutsKg,
      rebutsPourcentage: formTauxRebut,
      papierCartonConsommeKg: papierKg,
      adjuvantKg: 35,
      energieKwh: 350,
      eauRecycleeM3: 18,
      cadenceHoraireReelle: cadenceReelle,
      tauxDisponibilite: dispo,
      tauxPerformance: perf,
      tauxQualite: qualite,
      trsOEE: trs,
      ratioKgPar1000Alveoles: Number(((papierKg / (conforme || 1)) * 1000).toFixed(1)),
      rendementMatiereAlvParKg: formRendementMatiere,
      realisationCiblePourcent: Math.round((conforme / (shiftProductionTheoriqueAttendue || 1)) * 100),
      ecartProductionAlveoles: conforme - shiftProductionTheoriqueAttendue,
      statutValidation: targetStatus,
      validePar: targetStatus === 'VALIDE' ? newShift.responsableShift : undefined,
      dateValidation: targetStatus === 'VALIDE' ? new Date().toISOString() : undefined,
      derogationAccordee: newShift.derogationAccordee,
      motifDerogation: newShift.motifDerogation,
      statutControleQualite: statutQC,
      observations: newShift.observations
    };

    await db.productionShifts.add(record);

    // Si VALIDÉ : Alimentation automatique du stock de produits finis et déduction matière (CDC Section 5.1 in fine)
    if (targetStatus === 'VALIDE') {
      if (prod && conforme > 0) {
        await db.alveoleProducts.update(prod.id, {
          stockFardeaux: prod.stockFardeaux + fardeaux,
          stockTotalUnites: prod.stockTotalUnites + conforme
        });

        await db.stockMovements.add({
          id: `mvt-pf-${Date.now()}`,
          date: newShift.date,
          type: 'ENTREE_PRODUCTION_PF',
          articleType: 'PRODUIT_FINI',
          articleId: prod.id,
          articleNom: prod.nom,
          quantite: fardeaux,
          unite: 'Fardeau (100)',
          responsable: newShift.responsableShift,
          motif: `Entrée production validée ${reportId}`
        });
      }

      // Déduction du papier carton consommé
      const mpCarton = await db.rawMaterials.where('categorie').equals('PAPIER_CARTON').first();
      if (mpCarton && papierKg > 0) {
        await db.rawMaterials.update(mpCarton.id, {
          stockActuel: Math.max(0, mpCarton.stockActuel - papierKg)
        });

        await db.stockMovements.add({
          id: `mvt-mp-${Date.now()}`,
          date: newShift.date,
          type: 'SORTIE_PULPEUR',
          articleType: 'MATIERE_PREMIERE',
          articleId: mpCarton.id,
          articleNom: mpCarton.nom,
          quantite: papierKg,
          unite: 'Kg',
          responsable: newShift.responsableShift,
          motif: `Consommation pulpeur rapport ${reportId}`
        });
      }
    }

    // Rattachage officiel des incidents du jour à ce rapport de production
    if (incidentsDuJour.length > 0) {
      for (const inc of incidentsDuJour) {
        if (!inc.rapportProductionId) {
          await db.machineIncidents.update(inc.id, { rapportProductionId: reportId });
        }
      }
    }

    // Traçabilité Audit Log (Règle CDC)
    await db.auditLogs.add({
      id: `audit-prod-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: newShift.responsableShift,
      userRole: 'RESPONSABLE_PRODUCTION',
      action: targetStatus === 'VALIDE' ? 'VALIDATION_FICHE_PRODUCTION' : 'CREATION_FICHE_PRODUCTION',
      entite: 'PRODUCTION',
      description: `Rapport ${reportId} enregistré au statut ${targetStatus}. ${conforme} conformes, ${nonConforme} non conformes (${formTauxRebut}% rebut).`
    });

    // Alertes push instantanées dans la cloche du Directeur d'Usine
    if (formStatutRebut === 'ROUGE' || formTauxRebut > (factorySettings?.seuilAlerteTauxRebutMax ?? 5.0)) {
      await db.notifications.add({
        id: `notif-rebut-${Date.now()}`,
        type: 'production',
        title: `🚨 Taux de Rebut Critique : ${formTauxRebut}% (Shift du ${newShift.date})`,
        message: `Le rapport ${reportId} affiche un taux de rebut critique de ${formTauxRebut}% (> 5%). ${nonConforme} alvéoles non conformes. Contrôler les buses et le séchoir.`,
        date: new Date().toISOString(),
        isRead: false
      });
    }

    if ((Number(newShift.heuresArret) || 0) >= (factorySettings?.seuilAlerteArretMachineProlongeHeures ?? 1.5)) {
      await db.notifications.add({
        id: `notif-arret-${Date.now()}`,
        type: 'production',
        title: `⚠️ Arrêt Machine Prolongé : ${newShift.heuresArret}h (Shift du ${newShift.date})`,
        message: `Un temps d'arrêt machine imprévu de ${newShift.heuresArret}h a été consigné sur le shift unique. Motif : ${newShift.motifArret || 'Non précisé'}.`,
        date: new Date().toISOString(),
        isRead: false
      });
    }

    if (cadenceReelle < (factorySettings?.seuilAlerteCadenceMin ?? 1500) && cadenceReelle > 0) {
      await db.notifications.add({
        id: `notif-cadence-${Date.now()}`,
        type: 'production',
        title: `📉 Cadence Usine Faible : ${cadenceReelle} alv/h (Cible: 1 700)`,
        message: `La cadence réelle (${cadenceReelle} alv/h) sur le shift du ${newShift.date} est inférieure au seuil d'alerte (1 500 alv/h).`,
        date: new Date().toISOString(),
        isRead: false
      });
    }

    setShowShiftModal(false);
  };

  // Validation d'une fiche existante depuis la liste
  const handleValidateExistingShift = async (shift: ProductionShiftRecord) => {
    if (isAuditeur) {
      alert('Mode lecture seule : le Contrôleur / Auditeur ne peut pas valider un rapport de production.');
      return;
    }
    if (verifierBlocageAlerte()) return;
    const prod = products.find(p => p.id === shift.produitId) || products[0];
    const conforme = shift.alvéolesConformes;
    const fardeaux = Math.floor(conforme / (prod?.quantiteParFardeau || 100));
    const papierKg = shift.papierCartonConsommeKg;

    await db.productionShifts.update(shift.id, {
      statutValidation: 'VALIDE',
      validePar: 'Direction Production',
      dateValidation: new Date().toISOString()
    });

    if (prod && conforme > 0) {
      await db.alveoleProducts.update(prod.id, {
        stockFardeaux: prod.stockFardeaux + fardeaux,
        stockTotalUnites: prod.stockTotalUnites + conforme
      });
      await db.stockMovements.add({
        id: `mvt-pf-${Date.now()}`,
        date: shift.date,
        type: 'ENTREE_PRODUCTION_PF',
        articleType: 'PRODUIT_FINI',
        articleId: prod.id,
        articleNom: prod.nom,
        quantite: fardeaux,
        unite: 'Fardeau (100)',
        responsable: 'Direction Production',
        motif: `Validation a posteriori rapport ${shift.id}`
      });
    }

    if (papierKg > 0) {
      const mpCarton = await db.rawMaterials.where('categorie').equals('PAPIER_CARTON').first();
      if (mpCarton) {
        await db.rawMaterials.update(mpCarton.id, {
          stockActuel: Math.max(0, mpCarton.stockActuel - papierKg)
        });
      }
    }

    await db.auditLogs.add({
      id: `audit-val-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userNom: 'Direction Production',
      userRole: 'RESPONSABLE_PRODUCTION',
      action: 'VALIDATION_FICHE_PRODUCTION',
      entite: 'PRODUCTION',
      description: `Validation officielle de la fiche ${shift.id} : ${conforme} conformes intégrés au stock.`
    });
  };

  // ── Formulaire Contrôle Qualité (CDC 5.4) ──────────────────────────
  const [newQC, setNewQC] = useState<{
    date: string;
    heure: string;
    rapportProductionId: string;
    produitId: string;
    quantiteControlee: number;
    quantiteConforme: number;
    quantiteRejetee: number;
    typeDefaut: DefautQualiteType;
    detailsDefaut: string;
    causeProbable: string;
    actionCorrective: string;
    responsableControle: string;
    statutResolution: 'OUVERT' | 'EN_COURS' | 'CORRIGE' | 'CLOTURE';
  }>({
    date: todayStr,
    heure: '10:00',
    rapportProductionId: shifts[0]?.id || '',
    produitId: products[0]?.id || 'prod-alv-30-std',
    quantiteControlee: 500,
    quantiteConforme: 485,
    quantiteRejetee: 15,
    typeDefaut: 'SURFACE_IRREGULIERE',
    detailsDefaut: '',
    causeProbable: 'Fibre carton recyclé hétérogène en entrée de pulpeur',
    actionCorrective: 'Raffinage prolongé et contrôle visuel des grilles',
    responsableControle: 'Contrôleur Qualité Ligne 1',
    statutResolution: 'CORRIGE'
  });

  const handleSaveQC = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuditeur) {
      alert('Mode lecture seule : le Contrôleur / Auditeur ne peut pas enregistrer de contrôle qualité.');
      return;
    }
    const tauxRebut = newQC.quantiteControlee > 0 
      ? Number(((newQC.quantiteRejetee / newQC.quantiteControlee) * 100).toFixed(2))
      : 0;
    const statutSeuil = tauxRebut <= 3 ? 'VERT' : tauxRebut <= 5 ? 'ORANGE' : 'ROUGE';
    const prod = products.find(p => p.id === newQC.produitId);

    const record: QualityControlRecord = {
      id: `QC-${Date.now()}`,
      numeroControle: `QC-${newQC.date.replace(/-/g, '')}-${Math.floor(10 + Math.random() * 90)}`,
      date: newQC.date,
      heure: newQC.heure,
      rapportProductionId: newQC.rapportProductionId,
      produitId: newQC.produitId,
      produitNom: prod?.nom || 'Alvéole 30 Œufs',
      quantiteControlee: Number(newQC.quantiteControlee),
      quantiteConforme: Number(newQC.quantiteConforme),
      quantiteRejetee: Number(newQC.quantiteRejetee),
      tauxRebut,
      statutSeuil,
      typeDefaut: newQC.typeDefaut,
      detailsDefaut: newQC.detailsDefaut,
      causeProbable: newQC.causeProbable,
      actionCorrective: newQC.actionCorrective,
      responsableControle: newQC.responsableControle,
      statutResolution: newQC.statutResolution
    };

    await db.qualityControls.add(record);

    // Alerte automatique si dérive qualité critique (> 5%)
    if (statutSeuil === 'ROUGE') {
      await db.notifications.add({
        id: `notif-qc-${Date.now()}`,
        type: 'production',
        title: `🚨 Alerte Contrôle Qualité : Rebut ${tauxRebut}% (${newQC.typeDefaut})`,
        message: `Contrôle qualité ${record.numeroControle} : ${newQC.quantiteRejetee} pièces rejetées sur ${newQC.quantiteControlee}. Action : ${newQC.actionCorrective}.`,
        date: new Date().toISOString(),
        isRead: false
      });
    }

    setShowQCModal(false);
  };

  // ── Formulaire Fiche Incident Machine (CDC 5.5) ────────────────────
  const [newIncident, setNewIncident] = useState<{
    date: string;
    heureDebut: string;
    heureFin: string;
    equipementConcerne: string;
    natureIncident: IncidentNatureType;
    causeIdentifiee: string;
    mesuresPrises: string;
    recoursAssistanceExterieure: boolean;
    prestataireNom: string;
    impactProductionAlveoles: number;
    responsableResolution: string;
    statutCloture: 'EN_COURS' | 'RESOLU' | 'CLOTURE';
  }>({
    date: todayStr,
    heureDebut: '09:00',
    heureFin: '09:35',
    equipementConcerne: 'Mouleuse Rotative 4 Faces',
    natureIncident: 'BLOCAGE_MACHINE',
    causeIdentifiee: 'Bourrage de pâte sous les buses d\'aspiration',
    mesuresPrises: 'Arrêt immédiat, nettoyage à l\'eau pressurisée et redémarrage',
    recoursAssistanceExterieure: false,
    prestataireNom: '',
    impactProductionAlveoles: 950,
    responsableResolution: 'Amadou Bâ (Responsable de Production)',
    statutCloture: 'CLOTURE'
  });

  const handleSaveIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuditeur) {
      alert('Mode lecture seule : le Contrôleur / Auditeur ne peut pas déclarer d\'incident machine.');
      return;
    }
    // Calcul de la durée en minutes et heures
    const [hD, mD] = newIncident.heureDebut.split(':').map(Number);
    const [hF, mF] = newIncident.heureFin.split(':').map(Number);
    const minutes = Math.max(1, (hF * 60 + mF) - (hD * 60 + mD));
    const heures = Number((minutes / 60).toFixed(2));

    const record: MachineIncidentRecord = {
      id: `INC-${Date.now()}`,
      numeroIncident: `INC-${newIncident.date.replace(/-/g, '')}-${Math.floor(10 + Math.random() * 90)}`,
      date: newIncident.date,
      heureDebut: newIncident.heureDebut,
      heureFin: newIncident.heureFin,
      dureeArretMinutes: minutes,
      dureeArretHeures: heures,
      equipementConcerne: newIncident.equipementConcerne,
      natureIncident: newIncident.natureIncident,
      causeIdentifiee: newIncident.causeIdentifiee,
      mesuresPrises: newIncident.mesuresPrises,
      recoursAssistanceExterieure: newIncident.recoursAssistanceExterieure,
      prestataireNom: newIncident.prestataireNom,
      impactProductionAlveoles: Number(newIncident.impactProductionAlveoles),
      responsableResolution: newIncident.responsableResolution,
      statutCloture: newIncident.statutCloture
    };

    await db.machineIncidents.add(record);

    // Alerte automatique si arrêt machine prolongé (≥ 1.5h)
    if (heures >= (factorySettings?.seuilAlerteArretMachineProlongeHeures ?? 1.5)) {
      await db.notifications.add({
        id: `notif-inc-${Date.now()}`,
        type: 'production',
        title: `🛑 Alerte Arrêt Machine Prolongé : ${newIncident.equipementConcerne} (${heures}h)`,
        message: `Arrêt imprévu de ${minutes} min (${heures}h) déclaré sur ${newIncident.equipementConcerne}. Cause : ${newIncident.causeIdentifiee}. Impact : -${newIncident.impactProductionAlveoles} alvéoles.`,
        date: new Date().toISOString(),
        isRead: false
      });
    }

    setShowIncidentModal(false);
  };

  // ── Procédures A.2.1 ───────────────────────────────────────────────
  const [checkDemarrage, setCheckDemarrage] = useState({
    alimentationElectrique: true,
    arriveeEau: true,
    pulpeurPropre: true,
    moulesPositionnes: true,
    sechoirVide: true,
    epiPortes: true,
    autorisationChefEquipe: true,
    chefEquipeNom: 'Amadou Bâ',
    heureAutorisation: '05:55'
  });
  const [checkDescente, setCheckDescente] = useState({
    arretProgressifMachines: true,
    vidangePartiellePulpeur: true,
    nettoyageImmediat: true,
    coupureElectriqueGenerale: true,
    verrouillagesLocaux: true,
    rapportJournalierRempli: true,
    validePar: 'Amadou Bâ',
    heureDescente: '14:05'
  });

  // ── Handler Soumission Expression des Besoins (Étape 2) ──
  const handleCreateExpressionBesoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuditeur) {
      alert('Mode lecture seule : le Contrôleur / Auditeur ne peut pas émettre d\'expression de besoins.');
      return;
    }
    if (!checklistAujourdhui) {
      alert('🔒 CHECK-LIST OPÉRATIONNEL OBLIGATOIRE :\n\nVous devez d\'abord vérifier et valider les 6 points du Check-list de démarrage (tous RAS/OK) avant de pouvoir soumettre une Expression des Besoins.');
      setActiveTab('PROCEDURE_DEMARRAGE');
      return;
    }
    if (verifierBlocageAlerte()) return;
    try {
      const now = new Date();
      const currentDateStr = now.toISOString().slice(0, 10);
      const currentTimeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const numDemande = `DSM-${currentDateStr.replace(/-/g, '')}-${String(materialExitRequests.length + 1).padStart(2, '0')}`;

      const newReq: MaterialExitRequest = {
        id: `dsm-prod-${Date.now()}`,
        numeroDemande: numDemande,
        date: currentDateStr,
        heure: currentTimeStr,
        mpId: expressionForm.mpId,
        mpNom: expressionForm.mpNom,
        quantiteKgDemandee: Number(expressionForm.quantiteKgDemandee),
        shift: expressionForm.shift,
        ligneProduction: expressionForm.destinationLigne,
        demandeurNom: checklistAujourdhui?.chefEquipeNom || expressionForm.demandeurNom,
        motifBesoins: expressionForm.motifBesoins,
        cycleNumber: activeCycle,
        statut: 'EN_ATTENTE_AUTORISATION',
        observations: `Demande émise depuis la Production & TRS (Cycle #${activeCycle}) suite à la checklist validée (${checklistAujourdhui?.id || 'OK'}).`
      };

      await db.materialExitRequests.add(newReq);

      // Synchronisation automatique avec la Fiche 1 (Expression des Besoins) du cycle actif
      const existingF1 = await db.dailyOperationalSheets
        .filter(f => f.date === currentDateStr && (f.cycleNumber || 1) === activeCycle && f.typeFiche === 'FICHE_1_RECEPTION_TRI')
        .first();
      if (!existingF1) {
        const f1Id = `FOP-EB-${currentDateStr.replace(/-/g, '')}-C${activeCycle}`;
        await db.dailyOperationalSheets.add({
          id: f1Id,
          numeroFiche: f1Id,
          cycleNumber: activeCycle,
          typeFiche: 'FICHE_1_RECEPTION_TRI',
          date: currentDateStr,
          heure: currentTimeStr,
          shift: expressionForm.shift,
          agentResponsable: newReq.demandeurNom,
          chefEquipe: newReq.demandeurNom,
          signatureChefEquipe: newReq.demandeurNom,
          donnees: {
            sourceMatiere: 'Magasin Matières Premières',
            quantitePapierDemandeeKg: newReq.quantiteKgDemandee,
            additifsDemandes: `${newReq.mpNom} (${newReq.quantiteKgDemandee} ${expressionForm.unite})`,
            numeroDemandeLiee: numDemande
          },
          statutValidation: 'EN_ATTENTE_VALIDATION'
        });
      }

      // Notifier l'Assistante
      await db.notifications.add({
        id: `notif-assist-eb-${Date.now()}`,
        type: 'stock',
        title: `🔔 Demande d'Expression des Besoins ${numDemande} en attente`,
        message: `${newReq.demandeurNom} a demandé ${newReq.quantiteKgDemandee} ${expressionForm.unite} de ${newReq.mpNom}. En attente de votre validation.`,
        date: now.toISOString(),
        isRead: false,
        demandeId: newReq.id
      });

      await db.auditLogs.add({
        id: `audit-dsm-${Date.now()}`,
        timestamp: new Date().toISOString(),
        userNom: checklistAujourdhui?.chefEquipeNom || expressionForm.demandeurNom,
        userRole: 'RESPONSABLE_PRODUCTION',
        action: 'CREATION_EXPRESSION_BESOIN',
        entite: 'STOCK',
        description: `Demande d'expression des besoins ${numDemande} soumise au magasin : ${newReq.quantiteKgDemandee} ${expressionForm.unite} de ${newReq.mpNom} pour ${newReq.ligneProduction}.`
      });

      setShowExpressionModal(false);
      setPendingPrintDemande(newReq);
    } catch (err: any) {
      alert("Erreur lors de l'enregistrement de l'expression de besoin : " + err?.message);
    }
  };

  // ── Additifs officiels pour le calcul de la Fiche Opérationnelle ──
  const ADDITIFS_FORMULES = [
    { id: 'mp-akd-03', nom: 'AKD (Alkyl Ketene Dimer) — Hydrofuge Réactif', pourcentage: 1.5, unite: 'Kg' },
    { id: 'mp-amidon-cat-04', nom: 'Amidon Cationique Industriel — Liant Résistance', pourcentage: 1.0, unite: 'Kg' },
    { id: 'mp-cmc-05', nom: 'CMC (Carboxymethyl Cellulose) — Liant E466', pourcentage: 0.4, unite: 'Kg' },
    { id: 'mp-talc-06', nom: 'Talc Industriel (3000 mesh) — Lissage & Charge', pourcentage: 1.2, unite: 'Kg' },
    { id: 'mp-defoamer-07', nom: 'Anti-Mousse Defoamer Industriel', pourcentage: 0.08, unite: 'Litre' }
  ];

  // ── Calculs réactifs de la Fiche Opérationnelle selon les formules du client ──
  const fopCalculs = useMemo(() => {
    const niveauEauLitres = fopUniteEau === 'm³' ? fopNiveauEauRecyclee * 1000 : fopNiveauEauRecyclee;
    
    // Formule 1 : Besoin de matière première = (1000 grammes / 35) * objectif du jour
    const besoinPapierGrammes = (1000 / 35) * fopObjectifJour;
    const besoinPapierKg = Number((fopObjectifJour / 35).toFixed(1));

    // Formule 2 : Besoin additif = (eau nécessaire 1700 alv - eau recyclée disponible) * (% additif / 100)
    // Règle client : Si <= 0, pas de demande. Seuls les résultats positifs font l'objet d'une demande.
    const deltaEau = fopEauRequise1700 - niveauEauLitres;

    const additifsCalcul = ADDITIFS_FORMULES.map(add => {
      const brut = deltaEau * (add.pourcentage / 100);
      const besoinKgL = deltaEau > 0 ? Number(brut.toFixed(2)) : 0;
      const demandeRequise = deltaEau > 0 && besoinKgL > 0;
      return {
        ...add,
        besoinBrut: brut,
        besoinCalcule: besoinKgL,
        demandeRequise
      };
    });

    return {
      niveauEauLitres,
      besoinPapierGrammes,
      besoinPapierKg,
      deltaEau,
      additifs: additifsCalcul,
      nbAdditifsDemandes: additifsCalcul.filter(a => a.demandeRequise).length
    };
  }, [fopNiveauEauRecyclee, fopUniteEau, fopObjectifJour, fopEauRequise1700]);

  // ── Handler Génération Automatique des Expressions de Besoin (Fiche Opérationnelle) ──
  const handleGenererExpressionAutomatiqueFOP = async () => {
    if (!checklistAujourdhui) {
      alert('🔒 CHECK-LIST OPÉRATIONNEL OBLIGATOIRE :\n\nVous devez d\'abord vérifier et valider les 6 points du Check-list de démarrage (tous RAS/OK) avant de pouvoir transmettre l\'Expression des Besoins.');
      setActiveTab('PROCEDURE_DEMARRAGE');
      return;
    }
    if (verifierBlocageAlerte()) return;
    try {
      const now = new Date();
      const currentDateStr = now.toISOString().slice(0, 10);
      const currentTimeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const chefNom = checklistAujourdhui?.chefEquipeNom || 'Amadou Bâ (Chef de Production)';

      const demandesCreees: MaterialExitRequest[] = [];

      // 1. Demande de sortie Papier Cartons Recyclés OCC
      const numPapier = `DSM-${currentDateStr.replace(/-/g, '')}-01`;
      const reqPapier: MaterialExitRequest = {
        id: `dsm-papier-${Date.now()}`,
        numeroDemande: numPapier,
        date: currentDateStr,
        heure: currentTimeStr,
        mpId: 'mp-occ-01',
        mpNom: 'Balles Cartons Recyclés OCC 100%',
        quantiteKgDemandee: fopCalculs.besoinPapierKg,
        shift: 'SHIFT_UNIQUE_JOURNEE',
        ligneProduction: checklistAujourdhui?.ligneProduction || 'Ligne Shuliy 4 Faces',
        demandeurNom: chefNom,
        motifBesoins: `Fiche Opérationnelle (Cycle #${activeCycle}) : Besoin papier calculé selon formule (1000g/35) x ${fopObjectifJour} alvéoles = ${fopCalculs.besoinPapierKg} kg.`,
        cycleNumber: activeCycle,
        statut: 'EN_ATTENTE_AUTORISATION',
        observations: `Objectif jour: ${fopObjectifJour} alvéoles • Eau recyclée disponible: ${fopCalculs.niveauEauLitres} L.`
      };
      await db.materialExitRequests.add(reqPapier);
      demandesCreees.push(reqPapier);

      // 2. Demandes pour chaque additif SEULEMENT si résultat positif (règle stricte client)
      let idxAdd = 2;
      for (const add of fopCalculs.additifs) {
        if (add.demandeRequise && add.besoinCalcule > 0) {
          const numAdd = `DSM-${currentDateStr.replace(/-/g, '')}-${String(idxAdd).padStart(2, '0')}`;
          const reqAdd: MaterialExitRequest = {
            id: `dsm-add-${Date.now()}-${idxAdd}`,
            numeroDemande: numAdd,
            date: currentDateStr,
            heure: currentTimeStr,
            mpId: add.id,
            mpNom: add.nom,
            quantiteKgDemandee: add.besoinCalcule,
            shift: 'SHIFT_UNIQUE_JOURNEE',
            ligneProduction: checklistAujourdhui?.ligneProduction || 'Ligne Shuliy 4 Faces',
            demandeurNom: chefNom,
            motifBesoins: `Fiche Opérationnelle (Cycle #${activeCycle}) : Dosage additif (${add.pourcentage}%) sur déficit eau (${fopCalculs.deltaEau} L).`,
            cycleNumber: activeCycle,
            statut: 'EN_ATTENTE_AUTORISATION',
            observations: `Formule client : (${fopEauRequise1700} L - ${fopCalculs.niveauEauLitres} L) x ${add.pourcentage}% = ${add.besoinCalcule} ${add.unite}.`
          };
          await db.materialExitRequests.add(reqAdd);
          demandesCreees.push(reqAdd);
          idxAdd++;
        }
      }

      // Enregistrement de la Fiche Opérationnelle dans Dexie
      try {
        await db.operationalProductionSheets.put({
          id: `fop-${currentDateStr}-${Date.now()}`,
          date: currentDateStr,
          heure: currentTimeStr,
          responsableNom: chefNom,
          ligneProduction: checklistAujourdhui?.ligneProduction || 'Ligne Shuliy 4 Faces',
          shift: 'SHIFT_UNIQUE_JOURNEE',
          niveauEauRecycleeDisponibleLitres: fopCalculs.niveauEauLitres,
          uniteEauSaisie: fopUniteEau,
          objectifProductionJourAlveoles: fopObjectifJour,
          quantiteEauNecessaire1700AlvLitres: fopEauRequise1700,
          besoinMatierePremierePapierKg: fopCalculs.besoinPapierKg,
          besoinMatierePremierePapierGrammes: fopCalculs.besoinPapierGrammes,
          deltaEauLitres: fopCalculs.deltaEau,
          besoinsAdditifs: fopCalculs.additifs.map(a => ({
            additifId: a.id,
            additifNom: a.nom,
            pourcentage: a.pourcentage,
            besoinCalcule: a.besoinCalcule,
            unite: a.unite,
            demandeRequise: a.demandeRequise
          })),
          etapesProcess: etapesProcess.map(e => ({
            numero: e.num,
            nom: e.nom,
            description: e.desc,
            statut: e.statut === 'A_FAIRE' ? 'A_FAIRE' : e.statut === 'EN_COURS' ? 'EN_COURS' : 'TERMINE',
            heureValidation: e.heure
          })),
          statut: 'VALIDEE',
          dateCreation: now.toISOString()
        });
      } catch (errDb) {
        console.warn('operationalProductionSheets log:', errDb);
      }

      // Synchroniser la Fiche 1 (Expression des Besoins) dans dailyOperationalSheets pour le sous-menu 3
      try {
        const existingF1 = await db.dailyOperationalSheets
          .filter(f => f.date === currentDateStr && (f.cycleNumber || 1) === activeCycle && f.typeFiche === 'FICHE_1_RECEPTION_TRI')
          .first();
        const f1Donnees = {
          sourceMatiere: 'Magasin Matières Premières & Zone tampon alimentation pulpeur',
          quantitePapierDemandeeKg: fopCalculs.besoinPapierKg,
          etatConformiteLot: 'SEC',
          quantiteAdmisePulpeurKg: fopCalculs.besoinPapierKg,
          ecartRejetKg: 0,
          additifsDemandes: fopCalculs.additifs
            .filter(a => a.demandeRequise)
            .map(a => `${a.nom}: ${a.besoinCalcule} ${a.unite}`)
            .join(', ') || 'Aucun additif requis (eau recyclée suffisante)',
          visaMagasinBonSortie: demandesCreees.map(d => d.numeroDemande).join(', ')
        };

        if (existingF1) {
          await db.dailyOperationalSheets.update(existingF1.id, {
            donnees: f1Donnees,
            statutValidation: existingF1.statutValidation === 'VALIDE' ? 'VALIDE' : 'EN_ATTENTE_VALIDATION'
          });
        } else {
          const f1Id = `FOP-EB-${currentDateStr.replace(/-/g, '')}-C${activeCycle}`;
          await db.dailyOperationalSheets.add({
            id: f1Id,
            numeroFiche: f1Id,
            cycleNumber: activeCycle,
            typeFiche: 'FICHE_1_RECEPTION_TRI',
            date: currentDateStr,
            heure: currentTimeStr,
            shift: 'SHIFT_UNIQUE_JOURNEE',
            agentResponsable: chefNom,
            chefEquipe: chefNom,
            signatureChefEquipe: chefNom,
            donnees: f1Donnees,
            statutValidation: 'EN_ATTENTE_VALIDATION'
          });
        }
      } catch (errF1) {
        console.warn('Sync Fiche 1:', errF1);
      }

      // Audit Log
      await db.auditLogs.add({
        id: `audit-fop-${Date.now()}`,
        timestamp: now.toISOString(),
        userNom: chefNom,
        userRole: 'RESPONSABLE_PRODUCTION',
        action: 'EMISSION_FICHE_OPERATIONNELLE',
        entite: 'PRODUCTION',
        description: `Fiche opérationnelle validée. Objectif: ${fopObjectifJour} alv, Papier: ${fopCalculs.besoinPapierKg} kg. Eau recyclée: ${fopCalculs.niveauEauLitres} L. ${demandesCreees.length} demande(s) de sortie émise(s) au magasin.`
      });

      // Notification pour l'Assistante (doit valider avant que le Magasinier puisse sortir)
      await db.notifications.add({
        id: `notif-assist-${Date.now()}`,
        type: 'stock',
        title: `🔔 Expression des Besoins en attente de validation (${demandesCreees.length} bons)`,
        message: `${chefNom} a soumis une expression des besoins : ${fopCalculs.besoinPapierKg} kg papier carton + ${fopCalculs.nbAdditifsDemandes} additif(s). En attente de votre validation.`,
        date: now.toISOString(),
        isRead: false
      });

      // Notification pour le Magasinier (en attente de validation Assistante)
      await db.notifications.add({
        id: `notif-mag-${Date.now()}`,
        type: 'stock',
        title: `📦 Demande de sortie matières soumise — En attente validation Assistante`,
        message: `${chefNom} a soumis ${demandesCreees.length} demande(s) de sortie matières. Statut : EN ATTENTE VALIDATION ASSISTANTE. Consultez la section "Demandes de Sortie" pour suivre l'avancement.`,
        date: now.toISOString(),
        isRead: false
      });

      setPendingPrintDemande(reqPapier);
      alert(`✅ EXPRESSION DES BESOINS SOUMISE !\n\n• Besoin Papier : ${fopCalculs.besoinPapierKg} kg (pour ${fopObjectifJour} alvéoles)\n• Additifs demandés : ${fopCalculs.nbAdditifsDemandes} bon(s) ${fopCalculs.deltaEau <= 0 ? '(0 car eau recyclée suffisante)' : ''}\n\n📋 ETAPE SUIVANTE :\nL'Assistante doit valider ces demandes.\nLe Magasinier recevra la confirmation pour sortir les matières du stock.`);
    } catch (err: any) {
      alert("Erreur lors de la génération de la fiche opérationnelle : " + err?.message);
    }
  };

  // ── 5.6 Indicateurs Automatisés (Journalier / Hebdo / Mensuel) ─────
  type TimeScale = 'JOUR' | 'SEMAINE' | 'MOIS';
  const [kpiScale, setKpiScale] = useState<TimeScale>('JOUR');

  const kpiData = useMemo(() => {
    let dataset = shifts.filter(s => s.statutValidation === 'VALIDE' || !s.statutValidation);

    if (kpiScale === 'JOUR') {
      dataset = dataset.filter(s => s.date === todayStr);
    } else if (kpiScale === 'SEMAINE') {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      const minDate = d.toISOString().split('T')[0];
      dataset = dataset.filter(s => s.date >= minDate);
    } else {
      const monthPrefix = todayStr.slice(0, 7);
      dataset = dataset.filter(s => s.date.startsWith(monthPrefix));
    }

    const prodReelle = dataset.reduce((sum, s) => sum + s.alvéolesConformes, 0);
    const nonConforme = dataset.reduce((sum, s) => sum + (s.quantiteNonConforme || Math.round(s.alvéolesConformes * 0.03)), 0);
    const prodTotale = prodReelle + nonConforme;
    const papierKg = dataset.reduce((sum, s) => sum + s.papierCartonConsommeKg, 0);
    const heuresEffectives = dataset.reduce((sum, s) => sum + s.heuresFonctionnement, 0);
    const heuresPlanifiees = dataset.reduce((sum, s) => sum + s.heuresPlanifiees, 0) || (heuresEffectives || 8);
    const heuresArret = dataset.reduce((sum, s) => sum + s.heuresArret, 0);

    const cadenceReelle = heuresEffectives > 0 ? Math.round(prodTotale / heuresEffectives) : CADENCE_REELLE_CIBLE;
    const tauxRebut = prodTotale > 0 ? Number(((nonConforme / prodTotale) * 100).toFixed(2)) : 0;
    const rendementMatiere = papierKg > 0 ? Number((prodReelle / papierKg).toFixed(1)) : RENDEMENT_MATIERE_REF;
    const disponibilite = heuresPlanifiees > 0 ? Number((((heuresPlanifiees - heuresArret) / heuresPlanifiees) * 100).toFixed(1)) : 100;
    
    const prodCible = kpiScale === 'JOUR' ? CIBLE_JOUR : kpiScale === 'SEMAINE' ? (CIBLE_JOUR * 6) : CIBLE_MOIS;
    const realisationCible = Math.min(150, Math.round((prodReelle / (prodCible || 1)) * 100));
    const ecartProduction = prodReelle - prodCible;

    // Calculs TRS / OEE global (Disponibilité x Performance x Qualité)
    const performance = CADENCE_REELLE_CIBLE > 0 ? Number(((cadenceReelle / CADENCE_REELLE_CIBLE) * 100).toFixed(1)) : 100;
    const qualite = prodTotale > 0 ? Number(((prodReelle / prodTotale) * 100).toFixed(1)) : 100;
    const trs = Number(((disponibilite * performance * qualite) / 10000).toFixed(1));

    return {
      prodReelle,
      prodTotale,
      nonConforme,
      heuresEffectives,
      heuresArret,
      cadenceReelle,
      tauxRebut,
      rendementMatiere,
      disponibilite,
      performance,
      qualite,
      trs,
      prodCible,
      realisationCible,
      ecartProduction
    };
  }, [shifts, kpiScale, todayStr, CIBLE_JOUR, CIBLE_MOIS, CADENCE_REELLE_CIBLE, RENDEMENT_MATIERE_REF]);

  // Filtrage liste des shifts
  const filteredShifts = useMemo(() => {
    return shifts.filter(s => {
      const matchShift = selectedShiftFilter === 'TOUS' || s.shift === selectedShiftFilter;
      const matchStatus = selectedStatusFilter === 'TOUS' || 
                          (s.statutValidation || 'VALIDE') === selectedStatusFilter;
      return matchShift && matchStatus;
    });
  }, [shifts, selectedShiftFilter, selectedStatusFilter]);

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      
      {/* ══════════════════════════════════════════════════════════════════
          BANNIÈRE PRINCIPALE DU MODULE 2
          ══════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 p-5 sm:p-7 rounded-3xl text-white shadow-xl border border-slate-700/60 relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="px-3 py-1 rounded-full text-xs font-black bg-emerald-500 text-slate-950 flex items-center gap-1.5 shadow-sm">
              <Factory className="w-3.5 h-3.5" />
              MODULE 2 • PRODUCTION & CONTRÔLE QUALITÉ
            </span>
            <span className="text-xs text-slate-300 font-medium">
              Norme de référence : <strong>1 700 alv/h</strong> • Rendement : <strong>35 alv/kg</strong>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            Atelier de Fabrication & Assurance Qualité
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl leading-relaxed">
            Fiches de production journalières avec règles de cohérence strictes, gestion des défauts selon la typologie CDC, fiches d'incidents machines et indicateurs industriels automatisés.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2.5">
          <ExportPdfButton onExport={() => {
            const pdfRows = filteredShifts.map(s => ({
              shift: `${s.date} • ${s.shift || 'Shift'} (${s.responsableShift || 'Responsable'})`,
              machine: s.ligneProduction || 'Ligne Shuliy',
              prod: (s.alvéolesConformes || 0).toLocaleString('fr-FR'),
              trs: `${s.trsOEE || 0}%`,
              defects: `${s.rebutsPourcentage || 0}%`,
              status: s.statutValidation === 'VALIDE' ? 'Validé' : s.statutValidation === 'REJETE' ? 'Rejeté' : 'En attente',
            }));
            const totalProd = filteredShifts.reduce((acc, sh) => acc + (sh.alvéolesConformes || 0), 0);
            const trsMoy = filteredShifts.length > 0 ? (filteredShifts.reduce((acc, sh) => acc + (sh.trsOEE || 0), 0) / filteredShifts.length) : 0;
            const defMoy = filteredShifts.length > 0 ? (filteredShifts.reduce((acc, sh) => acc + (sh.rebutsPourcentage || 0), 0) / filteredShifts.length) : 0;
            exportProductionPdf(currentTheme.hex, pdfRows, {
              totalProd: `${totalProd.toLocaleString('fr-FR')} alv.`,
              trsMoyen: `${trsMoy.toFixed(1)}%`,
              tauxDefauts: `${defMoy.toFixed(1)}%`,
            });
          }} />
          {isAuditeur ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-slate-100 text-slate-600 font-bold text-xs border border-slate-200 shrink-0">
              <Lock className="w-3.5 h-3.5" /> Lecture Seule
            </span>
          ) : (
            <button
              onClick={() => {
                applyScenarioTest1();
                setShowShiftModal(true);
              }}
              className="px-4 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition-all shadow-md active:scale-95 flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nouvelle Fiche de Production
            </button>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          BANNIÈRE ALERTE PRODUCTION BLOQUANTE (ANNONCES & ALERTES)
          ══════════════════════════════════════════════════════════════════ */}
      {alertesBloquantes.length > 0 && (
        <div className="bg-rose-50 border-2 border-rose-400 rounded-3xl p-4 sm:p-5 flex flex-col gap-3 shadow-md">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5 animate-pulse" />
            <div>
              <h3 className="text-sm font-black text-rose-900">
                🚨 Production suspendue — {alertesBloquantes.length} alerte(s) active(s)
              </h3>
              <p className="text-xs text-rose-800 mt-0.5">
                Tout le processus opérationnel est bloqué jusqu'au clic sur <strong>« Traiter »</strong>. L'option <strong>« En cours de traitement »</strong> maintient le blocage jusqu'au traitement complet.
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {alertesBloquantes.map(al => (
              <div key={al.id} className="bg-white rounded-2xl p-3 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-black text-slate-900 block">{al.title}</span>
                  <span className="text-[11px] text-slate-600">{al.message}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!isChefProduction && !isAuditeur ? (
                    <>
                      <button
                        type="button"
                        onClick={() => marquerAlerteEnCours(al, currentUser)}
                        disabled={al.statutTraitement === 'EN_COURS_TRAITEMENT'}
                        className={`px-3 py-1.5 rounded-xl font-black text-[11px] flex items-center gap-1.5 transition-all ${
                          al.statutTraitement === 'EN_COURS_TRAITEMENT'
                            ? 'bg-amber-100 text-amber-800 border border-amber-300 cursor-default'
                            : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm cursor-pointer active:scale-95'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>En cours de traitement</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => marquerAlerteTraitee(al, currentUser)}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] shadow-sm cursor-pointer transition-all active:scale-95 flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Traiter</span>
                      </button>
                    </>
                  ) : (
                    <span className="px-3 py-1.5 rounded-xl bg-rose-100 text-rose-800 border border-rose-300 font-black text-[11px]">
                      {al.statutTraitement === 'EN_COURS_TRAITEMENT'
                        ? '⏳ En cours de traitement (Assistante)'
                        : '🔒 En attente Assistante'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          ONGLETS DU MODULE 2 (WORKFLOW OPÉRATIONNEL & PROTOCOLE INDUSTRIEL)
          ══════════════════════════════════════════════════════════════════ */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto scrollbar-none flex-nowrap">
        <button
          onClick={() => setActiveTab('PROCEDURE_DEMARRAGE')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all shrink-0 flex items-center gap-2 ${
            activeTab === 'PROCEDURE_DEMARRAGE'
              ? 'bg-emerald-600 text-white shadow-md'
              : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100 border border-emerald-200'
          }`}
        >
          <Power className="w-4 h-4" />
          <span>1. Procédure Démarrage Ligne</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
            activeTab === 'PROCEDURE_DEMARRAGE'
              ? 'bg-white/25 text-white'
              : 'bg-emerald-600 text-white'
          }`}>
            Étape 1
          </span>
        </button>

        <button
          onClick={() => {
            if (!checklistAujourdhui) {
              alert('🔒 CHECK-LIST OPÉRATIONNEL OBLIGATOIRE :\n\nValidez d\'abord les 6 points du Check-list de démarrage (tous RAS / OK) pour débloquer l\'Expression des Besoins.');
              setActiveTab('PROCEDURE_DEMARRAGE');
              return;
            }
            setActiveTab('EXPRESSION_BESOINS');
          }}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all shrink-0 flex items-center gap-2 ${
            activeTab === 'EXPRESSION_BESOINS'
              ? 'bg-amber-600 text-white shadow-md'
              : checklistAujourdhui
                ? 'bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-200'
                : 'bg-slate-100 text-slate-400 border border-slate-200 opacity-80'
          }`}
          title={checklistAujourdhui ? "Expression des besoins matières & additifs" : "Veuillez d'abord valider la checklist de démarrage"}
        >
          {checklistAujourdhui ? (
            <ClipboardList className="w-4 h-4 text-amber-300" />
          ) : (
            <Lock className="w-4 h-4 text-slate-400" />
          )}
          <span>2. Expression des Besoins</span>
          {(() => {
            const f1Today = dailyOperationalSheets.find(f => f.date === todayStr && f.typeFiche === 'FICHE_1_RECEPTION_TRI');
            const isValidee = f1Today?.statutValidation === 'VALIDE' || materialExitRequests.some(r => r.date === todayStr && (r.statut === 'VALIDEE_ASSISTANTE' || r.statut === 'APPROUVEE_DESTOCKEE'));
            const isSoumise = Boolean(f1Today) || materialExitRequests.some(r => r.date === todayStr);
            return (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                !checklistAujourdhui
                  ? 'bg-slate-200 text-slate-500'
                  : isValidee
                  ? 'bg-emerald-500 text-white'
                  : isSoumise
                  ? 'bg-amber-500 text-white animate-pulse'
                  : 'bg-slate-200 text-slate-700'
              }`}>
                {!checklistAujourdhui ? 'Étape 2 🔒' : isValidee ? 'Étape 2 ✓' : isSoumise ? 'Étape 2 ⏳' : 'Étape 2'}
              </span>
            );
          })()}
        </button>

        <button
          onClick={() => setActiveTab('FICHES_JOURNALIERES')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all shrink-0 flex items-center gap-2 ${
            activeTab === 'FICHES_JOURNALIERES'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'bg-indigo-50 text-indigo-900 hover:bg-indigo-100 border border-indigo-200'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>3. Fiches Opérationnelles (1 à 9)</span>
        </button>

        <button
          onClick={() => setActiveTab('AUDIT_CONTROLE_OP')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all shrink-0 flex items-center gap-2 ${
            activeTab === 'AUDIT_CONTROLE_OP'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>4. Audit & Contrôle (7 Outils)</span>
        </button>

        {!isChefProduction && (
          <button
            onClick={() => setActiveTab('STRATEGIE_PERFORMANCE')}
            className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all shrink-0 flex items-center gap-2 ${
              activeTab === 'STRATEGIE_PERFORMANCE'
                ? 'bg-amber-500 text-slate-950 shadow-md font-black'
                : 'bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-200'
            }`}
            title="Réservé à la Direction, Super Admin et Comptabilité"
          >
            <Award className="w-4 h-4" />
            <span>5. Stratégie & Primes</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab('SUIVI_JOURNALIER')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all shrink-0 flex items-center gap-2 ${
            activeTab === 'SUIVI_JOURNALIER'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Factory className="w-4 h-4" />
          5.1 Suivi Quart & TRS
        </button>

        <button
          onClick={() => setActiveTab('QUALITE_DEFAUTS')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all shrink-0 flex items-center gap-2 ${
            activeTab === 'QUALITE_DEFAUTS'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          5.4 Qualité & Défauts
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-700">
            {qualityControls.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('INCIDENTS_ARRETS')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all shrink-0 flex items-center gap-2 ${
            activeTab === 'INCIDENTS_ARRETS'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Wrench className="w-4 h-4" />
          5.5 Incidents & Arrêts
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-700">
            {machineIncidents.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('INDICATEURS_AUTO')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all shrink-0 flex items-center gap-2 ${
            activeTab === 'INDICATEURS_AUTO'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Activity className="w-4 h-4" />
          5.6 Indicateurs Auto
        </button>

        <button
          onClick={() => setActiveTab('MAINTENANCE_PREV')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all shrink-0 flex items-center gap-2 ${
            activeTab === 'MAINTENANCE_PREV'
              ? 'bg-orange-600 text-white shadow-md'
              : 'bg-orange-50 text-orange-900 hover:bg-orange-100 border border-orange-200'
          }`}
        >
          <Wrench className="w-4 h-4" />
          Maintenance Préventive
        </button>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU : ÉTAPE 1 OBLIGATOIRE - PROCÉDURE DE DÉMARRAGE LIGNE
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'PROCEDURE_DEMARRAGE' && (
        <ProcedureDemarrageSection onWorkflowUnlocked={() => setActiveTab('EXPRESSION_BESOINS')} />
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU : ÉTAPE 2 - EXPRESSION DES BESOINS DE PRODUCTION
          (ACCESSIBLE UNIQUEMENT APRÈS VALIDATION DE LA CHECKLIST DE DÉMARRAGE)
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'EXPRESSION_BESOINS' && (
        <div className="space-y-6 animate-fadeIn">
          {!checklistAujourdhui ? (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-3xl p-8 text-center max-w-2xl mx-auto space-y-4 shadow-sm my-6">
              <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto shadow-inner">
                <Lock className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <span className="px-3 py-1 rounded-full text-xs font-black bg-amber-200 text-amber-900 uppercase tracking-wider">
                  Accès Verrouillé • Procédure Séquentielle Usine
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-2">
                  Checklist de Démarrage Non Validée
                </h3>
                <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
                  Conformément au protocole d'exploitation de <strong>BS ALVÉOLES DU SÉNÉGAL SARL</strong>, le Chef d'Équipe / Responsable de Production doit impérativement avoir inspecté et validé la checklist des 10 points de contrôle avant de pouvoir émettre toute expression des besoins en matières premières ou additifs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('PROCEDURE_DEMARRAGE')}
                className="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-lg inline-flex items-center gap-2 transition-all cursor-pointer active:scale-95"
              >
                <Power className="w-4 h-4" />
                <span>Accéder à la Procédure de Démarrage Ligne</span>
              </button>
            </div>
          ) : (
            <>
              {/* Bannière de l'Étape 2 Validée */}
              <div className="bg-gradient-to-r from-amber-950 via-slate-900 to-slate-950 rounded-3xl p-6 text-white shadow-xl border border-amber-800/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-3 py-1 rounded-full bg-emerald-500 text-slate-950 text-xs font-black flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> Checklist Validée ({checklistAujourdhui.heureValidation})
                    </span>
                    <span className="px-3 py-1 rounded-full bg-blue-500 text-white text-xs font-black flex items-center gap-1">
                      <Droplets className="w-3.5 h-3.5" /> Eau Relevée : {checklistAujourdhui.releveEauRecyclee?.niveauEnLitres ?? 2500} L
                    </span>
                    <span className="px-3 py-1 rounded-full bg-amber-500 text-slate-950 text-xs font-black">
                      Étape 2 : Fiche Opérationnelle & Besoins
                    </span>
                  </div>
                  <h3 className="text-xl font-black tracking-tight">
                    Fiche Opérationnelle & Expression Automatique des Besoins
                  </h3>
                  <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                    Renseignez le niveau d'eau recyclée et l'objectif du jour. Le système calcule automatiquement le besoin en matière première 
                    <strong> (1000g / 35 x Objectif)</strong> et les besoins en additifs sur le déficit d'eau. Les additifs ne font l'objet d'une demande que si le résultat est strictement positif.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={handleGenererExpressionAutomatiqueFOP}
                    className="px-5 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg flex items-center gap-2 active:scale-95 transition-all cursor-pointer"
                    title="Générer automatiquement toutes les demandes conformes aux formules client"
                  >
                    <CheckCheck className="w-4 h-4" />
                    <span>Valider & Transmettre au Magasin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowExpressionModal(true)}
                    className="px-4 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/20 flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Demande Manuelle</span>
                  </button>
                </div>
              </div>

              {/* ═══════════════════════════════════════════════════════════
                  FICHE OPÉRATIONNELLE : PARAMÈTRES D'ENTRÉE & CALCULS AUTO
                  ═══════════════════════════════════════════════════════════ */}
              <div className="bg-white p-6 sm:p-7 rounded-3xl border border-slate-200 shadow-sm space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-2">
                  <div>
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-600">
                      Calcul Automatisé des Besoins (Directives Officielles)
                    </span>
                    <h4 className="text-base font-black text-slate-900 mt-0.5 flex items-center gap-2">
                      <Calculator className="w-5 h-5 text-amber-600" />
                      1. Paramètres d'Entrée de la Fiche Opérationnelle
                    </h4>
                  </div>
                  <span className="text-xs text-slate-500 font-medium">
                    Formules certifiées : Papier (1000g/35) • Additifs sur déficit d'eau
                  </span>
                </div>

                {/* Saisie des paramètres d'entrée */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                  {/* Niveau d'eau recyclée disponible */}
                  <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200">
                    <label className="block text-xs font-bold text-blue-950 mb-1 flex items-center gap-1">
                      <Droplets className="w-4 h-4 text-blue-600" />
                      Eau Recyclée Disponible *
                    </label>
                    <div className="flex items-center gap-2 mt-2">
                      <input
                        type="number"
                        min="0"
                        step={fopUniteEau === 'm³' ? "0.1" : "50"}
                        value={fopNiveauEauRecyclee}
                        onChange={e => setFopNiveauEauRecyclee(Number(e.target.value) || 0)}
                        className="w-full font-black text-lg p-2.5 rounded-xl border border-blue-300 bg-white text-blue-950"
                        required
                      />
                      <select
                        value={fopUniteEau}
                        onChange={e => setFopUniteEau(e.target.value as 'Litres' | 'm³')}
                        className="p-2.5 rounded-xl border border-blue-300 font-bold bg-white text-xs shrink-0"
                      >
                        <option value="Litres">Litres</option>
                        <option value="m³">m³</option>
                      </select>
                    </div>
                    <span className="text-[11px] text-blue-700/80 mt-1.5 block">
                      Volume effectif : <strong>{fopCalculs.niveauEauLitres.toLocaleString()} Litres</strong>
                    </span>
                  </div>

                  {/* Objectif de production du jour */}
                  <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200">
                    <label className="block text-xs font-bold text-amber-950 mb-1 flex items-center gap-1">
                      <Target className="w-4 h-4 text-amber-600" />
                      Objectif de Production du Jour *
                    </label>
                    <div className="mt-2">
                      <input
                        type="number"
                        min="500"
                        step="100"
                        value={fopObjectifJour}
                        onChange={e => setFopObjectifJour(Number(e.target.value) || 0)}
                        className="w-full font-black text-lg p-2.5 rounded-xl border border-amber-300 bg-white text-amber-950"
                        required
                      />
                    </div>
                    <span className="text-[11px] text-amber-700/80 mt-1.5 block">
                      Soit <strong>{Math.round(fopObjectifJour / 100)} paquets</strong> de 100 alvéoles
                    </span>
                  </div>

                  {/* Eau requise pour 1700 alvéoles (référence usine) */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <Clock className="w-4 h-4 text-slate-500" />
                      Eau pour 1 700 alvéoles (Référence)
                    </label>
                    <div className="mt-2">
                      <input
                        type="number"
                        min="500"
                        step="50"
                        value={fopEauRequise1700}
                        onChange={e => setFopEauRequise1700(Number(e.target.value) || 1500)}
                        className="w-full font-black text-lg p-2.5 rounded-xl border border-slate-300 bg-white text-slate-900"
                      />
                    </div>
                    <span className="text-[11px] text-slate-500 mt-1.5 block">
                      Norme Shuliy 4 faces : 1 500 L / 1 700 alvéoles
                    </span>
                  </div>
                </div>

                {/* Résultats des calculs automatiques */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                  
                  {/* Carte Besoin Papier */}
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50/50 border border-emerald-300">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-emerald-800">
                        Besoin Matière Première (Papier)
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-200 text-emerald-900">
                        Formule : (1000g / 35) × Objectif
                      </span>
                    </div>

                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="text-3xl font-black text-emerald-950">
                        {fopCalculs.besoinPapierKg.toLocaleString()}
                      </span>
                      <span className="text-base font-bold text-emerald-800">kg de papier</span>
                    </div>
                    <p className="text-xs text-emerald-700 mt-1">
                      Soit <strong>{Math.round(fopCalculs.besoinPapierGrammes).toLocaleString()} grammes</strong> de carton OCC requis pour {fopObjectifJour.toLocaleString()} alvéoles.
                    </p>

                    <div className="mt-4 pt-3 border-t border-emerald-200 flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700">Demande de sortie papier :</span>
                      <span className="font-black text-emerald-700 bg-emerald-100/80 px-2.5 py-1 rounded-lg">
                        Prête à l'émission ({fopCalculs.besoinPapierKg} kg)
                      </span>
                    </div>
                  </div>

                  {/* Carte Déficit en Eau & Additifs */}
                  <div className={`p-5 rounded-2xl border ${
                    fopCalculs.deltaEau <= 0
                      ? 'bg-blue-50/60 border-blue-300'
                      : 'bg-amber-50/70 border-amber-300'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-black uppercase tracking-wider ${
                        fopCalculs.deltaEau <= 0 ? 'text-blue-800' : 'text-amber-800'
                      }`}>
                        Bilan Déficit d'Eau & Déclencheur Additifs
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                        fopCalculs.deltaEau <= 0 ? 'bg-blue-200 text-blue-900' : 'bg-amber-200 text-amber-900'
                      }`}>
                        (Eau Requise - Eau Dispo)
                      </span>
                    </div>

                    <div className="mt-3 flex items-baseline gap-2">
                      <span className={`text-3xl font-black ${fopCalculs.deltaEau <= 0 ? 'text-blue-950' : 'text-amber-950'}`}>
                        {fopCalculs.deltaEau <= 0 ? '0' : fopCalculs.deltaEau.toLocaleString()}
                      </span>
                      <span className="text-base font-bold text-slate-700">Litres de déficit</span>
                    </div>

                    {fopCalculs.deltaEau <= 0 ? (
                      <p className="text-xs text-blue-700 mt-1 font-medium">
                        💧 <strong>Eau recyclée suffisante</strong> ({fopCalculs.niveauEauLitres} L ≥ {fopEauRequise1700} L). 
                        Conformément à la directive client, <strong>aucune demande de sortie d'additif n'est émise</strong> car le résultat est nul ou négatif.
                      </p>
                    ) : (
                      <p className="text-xs text-amber-800 mt-1 font-medium">
                        ⚠️ <strong>Déficit d'eau de {fopCalculs.deltaEau} L</strong> : Seuls les additifs ayant un besoin positif feront l'objet d'une demande de sortie au magasin.
                      </p>
                    )}

                    <div className="mt-4 pt-3 border-t border-slate-200/80 flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700">Demandes additifs à émettre :</span>
                      <span className={`font-black px-2.5 py-1 rounded-lg ${
                        fopCalculs.nbAdditifsDemandes > 0 
                          ? 'bg-amber-200 text-amber-900' 
                          : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {fopCalculs.nbAdditifsDemandes} bon(s) requis
                      </span>
                    </div>
                  </div>

                </div>

                {/* Tableau Détaillé des Additifs & Formules */}
                <div className="mt-4 border border-slate-200 rounded-2xl overflow-hidden text-xs">
                  <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-black text-slate-700 uppercase tracking-wider text-[11px]">
                      Détail des 5 Additifs Chimiques : Application de la Formule Client
                    </span>
                    <span className="text-[10px] text-slate-500 font-bold">
                      Formule : (1700 alv - Eau Recyclée) × (% Additif / 100)
                    </span>
                  </div>

                  <table className="w-full text-left">
                    <thead className="bg-slate-100/60 text-slate-500 uppercase tracking-wider text-[10px] border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4">Additif Chimique</th>
                        <th className="py-2.5 px-3 text-center">Dosage (%)</th>
                        <th className="py-2.5 px-3 text-center">Formule de Calcul</th>
                        <th className="py-2.5 px-3 text-center">Besoin Calculé</th>
                        <th className="py-2.5 px-4 text-right">Demande de Sortie</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {fopCalculs.additifs.map(add => (
                        <tr key={add.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-bold text-slate-800">
                            {add.nom}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-600">
                            {add.pourcentage}%
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-[11px] text-slate-500">
                            ({fopEauRequise1700} - {fopCalculs.niveauEauLitres}) × {add.pourcentage}%
                          </td>
                          <td className="py-3 px-3 text-center font-black text-sm">
                            <span className={add.demandeRequise ? 'text-amber-700' : 'text-slate-400'}>
                              {add.besoinCalcule} {add.unite}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {add.demandeRequise ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
                                <Check className="w-3 h-3" /> Demande Requise
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">
                                Résultat ≤ 0 (Aucune sortie)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Bouton de validation rapide */}
                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={handleGenererExpressionAutomatiqueFOP}
                    className="px-6 py-3.5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shadow-lg flex items-center gap-2 cursor-pointer active:scale-95 transition-all shadow-amber-600/20"
                  >
                    <CheckCheck className="w-4 h-4" />
                    <span>Enregistrer & Transmettre l'Expression des Besoins à l'Assistante</span>
                  </button>
                </div>
              </div>

              {/* ═══════════════════════════════════════════════════════════
                  SUITE LOGIQUE DU PROCESS INDUSTRIEL (LES 10 ÉTAPES CLIENT)
                  ═══════════════════════════════════════════════════════════ */}
              <div className="bg-white p-6 sm:p-7 rounded-3xl border border-slate-200 shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-2">
                  <div>
                    <span className="text-[11px] font-black uppercase tracking-wider text-indigo-600">
                      Cycle de Fabrication & Expression des Besoins (Directives Client)
                    </span>
                    <h4 className="text-base font-black text-slate-900 mt-0.5 flex items-center gap-2">
                      <Layers className="w-5 h-5 text-indigo-600" />
                      2. Suite Logique du Processus de Fabrication (9 Étapes Séquentielles) — Cycle #{activeCycle}
                    </h4>
                  </div>
                  <span className="text-xs text-slate-500 font-medium">
                    Pulpage → Homogénéisation → Moulage → Qualité Moulage → Eau Recyclée → Séchage → Qualité Séchage → Conditionnement → Stockage
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-9 gap-2.5">
                  {etapesProcess.map((et, idx) => {
                    const isValide = et.statut === 'VALIDE';
                    const isEnCours = et.statut === 'EN_COURS';
                    const isVerrouille = idx > 0 && etapesProcess[idx - 1].statut !== 'VALIDE';
                    const isEtape1Attente = false;

                    return (
                      <div
                        key={et.num}
                        onClick={() => handleToggleEtape(et.num)}
                        className={`p-3 rounded-2xl border transition-all select-none flex flex-col justify-between ${
                          isValide
                            ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 shadow-xs cursor-pointer'
                            : isEnCours
                            ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-300 text-amber-950 shadow-xs cursor-pointer'
                            : isVerrouille
                            ? 'bg-slate-100/70 border-slate-200 text-slate-400 opacity-60 cursor-not-allowed'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className={`w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center ${
                              isValide
                                ? 'bg-emerald-600 text-white'
                                : isEnCours
                                ? 'bg-amber-500 text-white animate-pulse'
                                : isVerrouille
                                ? 'bg-slate-200 text-slate-400'
                                : 'bg-slate-200 text-slate-600'
                            }`}>
                              {et.num}
                            </span>
                            <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                              isValide 
                                ? 'bg-emerald-200 text-emerald-900' 
                                : isEnCours 
                                ? 'bg-amber-200 text-amber-900 border border-amber-300' 
                                : isVerrouille
                                ? 'bg-slate-200 text-slate-400'
                                : 'bg-slate-200 text-slate-500'
                            }`}>
                              {isValide ? '✓ Fait' : isEnCours ? '⏳ Attente Assist.' : isVerrouille ? '🔒 Séquence' : 'À faire'}
                            </span>
                          </div>
                          <h5 className="font-black text-[11px] leading-tight break-words">
                            {et.nom}
                          </h5>
                          <p className="text-[10px] text-slate-500 mt-1 leading-snug line-clamp-2 break-words">
                            {et.desc}
                          </p>
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-slate-200/60 text-[10px] flex items-center justify-between gap-1 font-mono whitespace-nowrap">
                          <span className="text-slate-400">Heure</span>
                          <span className="font-bold text-slate-700">{et.heure || '—'}</span>
                        </div>

                        {/* Indication d'action pour le chef de production ou l'assistante */}
                        {isEtape1Attente && isAssistante && (
                          <div className="mt-2 pt-1 border-t border-amber-200">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleEtape(1);
                              }}
                              className="w-full text-center py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[9px] cursor-pointer shadow-xs"
                            >
                              Valider (Assistante)
                            </button>
                          </div>
                        )}

                        {isEnCours && (
                          <div className="mt-2 pt-1 border-t border-amber-200">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const targetType = ETAPE_FICHE_MAP[et.num]?.typeFiche || null;
                                setRequestedFicheType(targetType);
                                setActiveTab('FICHES_JOURNALIERES');
                              }}
                              className="w-full text-center py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-black text-[9px] cursor-pointer shadow-xs"
                            >
                              Renseigner Étape {et.num} →
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tableau des Demandes d'Expression des Besoins */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-black text-slate-900">
                      3. Registre des Bons d'Expression des Besoins Émis ({materialExitRequests.length})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Circuit officiel : Production (Émission) → Assistante (Validation) → Magasin (Vérification & Livraison)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                      {materialExitRequests.filter(r => r.statut === 'EN_ATTENTE_AUTORISATION' || r.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE').length} en attente Assistante
                    </span>
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                      {materialExitRequests.filter(r => r.statut === 'VALIDEE_ASSISTANTE').length} validée(s) / à livrer
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-100">
                      <tr>
                        <th className="py-3 px-5">Réf & Horodatage</th>
                        <th className="py-3 px-4">Matière / Additif</th>
                        <th className="py-3 px-4 text-center">Quantité</th>
                        <th className="py-3 px-4">Destination & Shift</th>
                        <th className="py-3 px-4">Chef Demandeur</th>
                        <th className="py-3 px-4 text-center">Statut Magasin</th>
                        <th className="py-3 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {materialExitRequests.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400">
                            Aucune expression des besoins enregistrée pour le moment. Utilisez « Enregistrer & Transmettre l'Expression des Besoins à l'Assistante » ou « Demande Manuelle ».
                          </td>
                        </tr>
                      ) : (
                        materialExitRequests.map(req => {
                          const isEnAttente = req.statut === 'EN_ATTENTE_AUTORISATION' || req.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE';
                          const isValideeAssistante = req.statut === 'VALIDEE_ASSISTANTE';
                          const isApprouvee = req.statut === 'APPROUVEE_DESTOCKEE';

                          return (
                            <tr key={req.id} className="hover:bg-slate-50/80 transition-colors">
                              <td className="py-3.5 px-5">
                                <span className="font-bold text-slate-900 font-mono">{req.numeroDemande}</span>
                                <div className="text-[10px] text-slate-500 font-semibold">
                                  {req.date} {req.heure ? `à ${req.heure}` : ''}
                                </div>
                              </td>
                              <td className="py-3.5 px-4">
                                <strong className="text-slate-900 block">{req.mpNom}</strong>
                                <span className="text-[10px] text-slate-500 truncate max-w-xs block">
                                  {req.motifBesoins}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-center font-black text-amber-700 text-sm">
                                {req.quantiteKgDemandee.toLocaleString()} {req.mpNom.toLowerCase().includes('eau') || req.mpNom.toLowerCase().includes('mousse') ? 'L' : 'kg'}
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="font-bold text-slate-800 text-[11px]">{req.ligneProduction}</div>
                                <span className="text-[10px] text-slate-400 font-semibold">{req.shift}</span>
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="font-bold text-slate-800">{req.demandeurNom}</div>
                                <span className="text-[10px] text-slate-400">Chef de Production</span>
                              </td>
                              <td className="py-3.5 px-4 text-center">
                                {isEnAttente ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
                                    <Clock className="w-3 h-3 text-amber-600" />
                                    En attente Assistante
                                  </span>
                                ) : isValideeAssistante ? (
                                  <div>
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-blue-100 text-blue-800 border border-blue-300 whitespace-nowrap">
                                      <CheckCircle2 className="w-3 h-3 text-blue-600 shrink-0" />
                                      Validée • À livrer
                                    </span>
                                    {req.valideeParAssistante && (
                                      <div className="text-[9px] text-slate-400 mt-0.5 font-medium">
                                        Par {req.valideeParAssistante}
                                      </div>
                                    )}
                                  </div>
                                ) : isApprouvee ? (
                                  <div>
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                      Livrée & Déstockée
                                    </span>
                                    <div className="text-[9px] text-slate-400 mt-0.5 font-medium">
                                      Par {req.autorisePar || 'Magasinier'}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-red-100 text-red-800">
                                    Rejetée
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-5 text-right whitespace-nowrap">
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
                                      demandeurPoste: 'Chef d\'Équipe / Responsable de Production',
                                      motifBesoins: req.motifBesoins,
                                      autorisePar: req.autorisePar,
                                      dateAutorisation: req.dateAutorisation,
                                      heureAutorisation: req.heureAutorisation,
                                      statut: req.statut
                                    });
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-[10px] inline-flex items-center gap-1 transition-all shadow-xs cursor-pointer"
                                  title="Télécharger / Imprimer la Fiche A4"
                                >
                                  <Printer className="w-3 h-3 text-white" />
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
              </div>
            </>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU : ÉTAPE 3 - LES 6 FICHES OPÉRATIONNELLES JOURNALIÈRES
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'FICHES_JOURNALIERES' && (
        <FichesOperationnellesSection
          currentUser={currentUser}
          activeCycle={activeCycle}
          requestedFicheType={requestedFicheType}
          onConsumedRequestedFiche={() => setRequestedFicheType(null)}
          onStartNewCycle={async (eauRestanteLitres) => {
            const nextCycle = activeCycle + 1;
            const now = new Date();
            const heureNow = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
            if (factorySettings?.id) {
              await db.factorySettings.update(factorySettings.id, {
                productionCycleDate: todayStr,
                productionCycleNumber: nextCycle
              });
            }
            await db.notifications.add({
              id: `notif-new-cycle-${Date.now()}`,
              type: 'production',
              title: `🔄 Nouveau Cycle #${nextCycle} démarré (${heureNow})`,
              message: `${currentUser?.name || 'Chef de Production'} a clôturé le Cycle #${activeCycle} (archivé) et ouvert le Cycle #${nextCycle} avec ${eauRestanteLitres} L d'eau recyclée restante.`,
              date: now.toISOString(),
              heure: heureNow,
              auteurNom: currentUser?.name || 'Chef de Production',
              auteurRole: 'RESPONSABLE_PRODUCTION',
              priorite: 'NORMALE',
              isRead: false
            });
            setFopNiveauEauRecyclee(eauRestanteLitres);
            setFopUniteEau('Litres');
            setEtapesProcess(prev => prev.map(e => ({ ...e, statut: 'A_FAIRE', heure: '' })));
            setActiveTab('EXPRESSION_BESOINS');
          }}
        />
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU : ÉTAPE 3 - LES 7 OUTILS D'AUDIT & CONTRÔLE OPÉRATIONNEL
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'AUDIT_CONTROLE_OP' && (
        <AuditControleOperationnelSection hideFinancials={isChefProduction} />
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU : ÉTAPE 4 - STRATÉGIE DE PERFORMANCE & PRIMES D'ÉQUIPES
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'STRATEGIE_PERFORMANCE' && (
        <StrategiePerformanceSection />
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU ONGLET 1 : 5.1 FICHES DE PRODUCTION & RÈGLES DE COHÉRENCE
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'SUIVI_JOURNALIER' && (
        <div className="space-y-6">
          
          {/* Barre d'information organisation & filtres */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500">Organisation usine :</span>
              <div className="px-3 py-1.5 bg-amber-50 border border-amber-300/80 rounded-xl text-xs font-bold text-amber-950 flex flex-wrap items-center gap-2 shadow-xs">
                <span className="font-black text-amber-900">⭐ 1 Seul Shift (8h • Pause 1h)</span>
                <span className="text-amber-400">•</span>
                <span>1 Seule Équipe</span>
                <span className="text-amber-400">•</span>
                <span>1 Seule Ligne Shuliy</span>
                <span className="text-amber-400">•</span>
                <span className="text-slate-700">Du Lundi au Samedi</span>
              </div>

              <select
                value={selectedStatusFilter}
                onChange={e => setSelectedStatusFilter(e.target.value)}
                className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700"
              >
                <option value="TOUS">Tous les Statuts</option>
                <option value="VALIDE">Validés (En stock)</option>
                <option value="SOUMIS_VALIDATION">Soumis à Validation</option>
                <option value="BROUILLON">Brouillons provisoires</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportShiftsToCsv}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 flex items-center gap-1.5 transition-colors shadow-xs"
                title="Exporter tous les relevés de production en format CSV / Excel"
              >
                <Download className="w-3.5 h-3.5 text-slate-600" />
                <span>Export CSV</span>
              </button>
              <div className="text-xs text-slate-500 font-semibold">
                {filteredShifts.length} fiche(s) de production
              </div>
            </div>
          </div>

          {/* Liste des Fiches de Production Journalière */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-black uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Rapport & Date</th>
                    <th className="py-3 px-4">Équipe / Poste</th>
                    <th className="py-3 px-4">Temps Fonc. / Arrêt</th>
                    <th className="py-3 px-4">Total Fabriqué</th>
                    <th className="py-3 px-4">Conformes (Lots)</th>
                    <th className="py-3 px-4">Rebuts / Taux</th>
                    <th className="py-3 px-4">Cadence Réelle</th>
                    <th className="py-3 px-4">Statut Validation</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredShifts.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500 font-semibold">
                        Aucun rapport de production ne correspond aux filtres.
                      </td>
                    </tr>
                  ) : (
                    filteredShifts.map(s => {
                      const statut = s.statutValidation || 'VALIDE';
                      const taux = s.rebutsPourcentage || 0;
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 font-bold text-slate-900">
                            <div>{s.numeroRapport || s.id}</div>
                            <div className="text-[10px] text-slate-400 font-normal">{s.date}</div>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-black text-slate-900">
                              Shift Unique 8h
                            </span>
                            <div className="text-[10px] text-amber-700 font-bold">Pause 1h • Équipe Unique</div>
                            <div className="text-[10px] text-slate-500">{s.responsableShift || 'Chef d\'équipe'}</div>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-black text-slate-900">{s.heuresFonctionnement}h effectives</span>
                            <div className="text-[10px] text-slate-400">sur {s.heuresPlanifiees || 8}h ({s.heuresPause ?? 1}h pause)</div>
                            {s.heuresArret > 0 && (
                              <div className="text-[10px] text-red-600 font-semibold">
                                {s.heuresArret}h arrêt ({s.motifArret || 'Non précisé'})
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-black text-slate-900">
                            {(s.quantiteTotaleFabriquee || s.alvéolesConformes).toLocaleString()} alv.
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-black text-emerald-700">{s.alvéolesConformes.toLocaleString()} alv.</span>
                            <div className="text-[10px] text-slate-500">{s.fardeauxEmballes} fardeaux (100)</div>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              taux <= 3 ? 'bg-emerald-100 text-emerald-800' :
                              taux <= 5 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'
                            }`}>
                              {taux}% ({s.quantiteNonConforme || Math.round(s.alvéolesConformes * 0.03)} alv)
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`font-black ${s.cadenceHoraireReelle >= CADENCE_REELLE_CIBLE ? 'text-indigo-700' : 'text-amber-700'}`}>
                              {s.cadenceHoraireReelle} alv/h
                            </span>
                            <div className="text-[10px] text-slate-400">Cible: 1 700</div>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider ${
                              statut === 'VALIDE' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                              statut === 'SOUMIS_VALIDATION' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                              'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}>
                              {statut === 'VALIDE' ? '✓ Validé' :
                               statut === 'SOUMIS_VALIDATION' ? '⏳ En validation' : 'Brouillon'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => exportFicheJournalierePdf(s, currentTheme.hex)}
                                title="Imprimer / Exporter Fiche Journalière PDF"
                                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition-colors shadow-xs"
                              >
                                <Printer className="w-3.5 h-3.5 text-slate-600" />
                              </button>
                              {statut !== 'VALIDE' ? (
                                <button
                                  onClick={() => handleValidateExistingShift(s)}
                                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-sm transition-all"
                                >
                                  Valider →
                                </button>
                              ) : (
                                <button
                                  onClick={() => setViewingShift(s)}
                                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
                                >
                                  Consulter
                                </button>
                              )}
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
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU ONGLET : 5.2 PRODUITS FINIS SORTIE USINE & STOCK RÉEL
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'PRODUITS_FINIS' && (() => {
        const totalFardeauxStock = products.reduce((sum, p) => sum + (p.stockFardeaux || 0), 0);
        const totalUnitesStock = products.reduce((sum, p) => sum + (p.stockTotalUnites || 0), 0);
        const totalValeurStock = products.reduce((sum, p) => sum + ((p.stockFardeaux || 0) * (p.prixFardeauFCFA || 3500)), 0);
        const totalFabriqueConforme = shifts.filter(s => s.statutValidation === 'VALIDE').reduce((sum, s) => sum + (s.alvéolesConformes || 0), 0);
        const pfMovements = stockMovements.filter(m => m.type === 'ENTREE_PRODUCTION_PF' || m.articleType === 'PRODUIT_FINI');

        return (
          <div className="space-y-6">
            {/* Bannière Header */}
            <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-indigo-950 p-6 rounded-3xl text-white shadow-xl border border-blue-800/60">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40 flex items-center gap-1">
                      <Boxes className="w-3.5 h-3.5" />
                      Section 5.1 & 5.2 du Cahier des Charges
                    </span>
                    <span className="text-xs text-slate-400">• Sortie de Séchoir & Conditionnement Fardeaux</span>
                  </div>
                  <h3 className="font-extrabold text-xl sm:text-2xl tracking-tight">Magasin des Produits Finis Usine</h3>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl leading-relaxed">
                    Alvéoles séchées, contrôlées et ficelées par <strong>paquets de 100 unités (fardeaux)</strong>. Le stock est alimenté en temps réel par la validation des fiches de production journalières (égalité stricte : Total = Conformes + Rebuts).
                  </p>
                </div>

                {!isChefProduction && (
                  <div className="bg-blue-900/40 border border-blue-500/30 rounded-2xl p-4 text-right shrink-0">
                    <span className="text-[10px] font-bold text-blue-300 uppercase tracking-wider block">Valeur Stock Usine</span>
                    <div className="text-2xl font-black text-white mt-1">
                      {totalValeurStock.toLocaleString('fr-FR')} <span className="text-xs font-semibold text-blue-400">FCFA</span>
                    </div>
                    <span className="text-[10px] text-blue-300">Base tarif standard 3 500 FCFA/lot</span>
                  </div>
                )}
              </div>

              {/* 4 Indicateurs Synthétiques */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-blue-800/50">
                <div className="bg-slate-900/60 p-3.5 rounded-2xl border border-slate-800">
                  <span className="text-[10px] font-bold text-blue-300 uppercase block">Fardeaux en Stock</span>
                  <div className="text-2xl font-black text-white mt-0.5">{totalFardeauxStock.toLocaleString('fr-FR')}</div>
                  <span className="text-[10px] text-slate-400">Lots de 100 ficelés</span>
                </div>
                <div className="bg-slate-900/60 p-3.5 rounded-2xl border border-slate-800">
                  <span className="text-[10px] font-bold text-emerald-300 uppercase block">Unités Totales Prêtes</span>
                  <div className="text-2xl font-black text-emerald-400 mt-0.5">{totalUnitesStock.toLocaleString('fr-FR')}</div>
                  <span className="text-[10px] text-slate-400">Alvéoles contrôlées</span>
                </div>
                <div className="bg-slate-900/60 p-3.5 rounded-2xl border border-slate-800">
                  <span className="text-[10px] font-bold text-amber-300 uppercase block">Cumul Fabriqué Conforme</span>
                  <div className="text-2xl font-black text-amber-400 mt-0.5">{totalFabriqueConforme.toLocaleString('fr-FR')}</div>
                  <span className="text-[10px] text-slate-400">Depuis fiches validées</span>
                </div>
                <div className="bg-slate-900/60 p-3.5 rounded-2xl border border-slate-800">
                  <span className="text-[10px] font-bold text-indigo-300 uppercase block">Formats Actifs</span>
                  <div className="text-2xl font-black text-indigo-400 mt-0.5">{products.length}</div>
                  <span className="text-[10px] text-slate-400">Moulages référencés</span>
                </div>
              </div>
            </div>

            {/* Grille des Produits Finis Référencés */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {products.map(p => {
                const fardeaux = p.stockFardeaux || 0;
                const unites = p.stockTotalUnites || 0;
                const alerte = fardeaux <= (p.seuilAlerteFardeaux || 50);

                return (
                  <div key={p.id} className="p-5 rounded-3xl border border-slate-200 bg-white shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
                    <div>
                      <div className="flex justify-between items-start">
                        <span className="text-[10px] font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">{p.reference}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          alerte ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                        }`}>
                          Format {p.format}
                        </span>
                      </div>
                      <h4 className="font-extrabold text-slate-900 text-base mt-2">{p.nom}</h4>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-relaxed">{p.description}</p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5">
                      <div className="flex justify-between items-baseline">
                        <span className="text-xs font-semibold text-slate-500">Stock Disponible :</span>
                        <span className="text-2xl font-black text-slate-900">
                          {fardeaux.toLocaleString('fr-FR')} <span className="text-xs font-normal text-slate-500">fardeaux</span>
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500">Alvéoles individuelles :</span>
                        <span className="font-bold text-slate-800">{unites.toLocaleString('fr-FR')} pcs</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500">Poids unitaire moyen :</span>
                        <span className="font-semibold text-slate-700">{p.poidsMoyenGrammes || 68}g</span>
                      </div>
                      {!isChefProduction && (
                        <div className="flex justify-between items-center text-xs pt-2 border-t border-dashed border-slate-200">
                          <span className="text-slate-500">Tarif usine officiel :</span>
                          <span className="font-black text-emerald-700">3 500 FCFA / lot</span>
                        </div>
                      )}
                      {alerte && (
                        <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800 flex items-center gap-1.5 mt-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Seuil sécurité bas (≤ {p.seuilAlerteFardeaux || 50} fardeaux)</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Traçabilité des Entrées de Production en Stock */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    <PackageCheck className="w-4.5 h-4.5 text-blue-600" />
                    Historique des Entrées en Stock PF issues de la Production
                  </h4>
                  <p className="text-xs text-slate-500">Flux automatisé déclenché lors de la validation des fiches de shift (CDC Section 5.1 in fine)</p>
                </div>
                <span className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
                  {pfMovements.length} entrée(s) enregistrée(s)
                </span>
              </div>

              {pfMovements.length === 0 ? (
                <div className="text-center py-10 text-slate-400 text-xs">
                  Aucune entrée de production enregistrée pour le moment. Validez une fiche de shift pour alimenter automatiquement le stock de produits finis.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-100">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-100">
                      <tr>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Produit Fini</th>
                        <th className="py-3 px-4 text-center">Fardeaux Entrés</th>
                        <th className="py-3 px-4 text-center">Alvéoles Conformes</th>
                        <th className="py-3 px-4">Responsable Shift</th>
                        <th className="py-3 px-4">Motif / Rapport</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pfMovements.slice(0, 15).map(m => (
                        <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 font-mono font-medium text-slate-700">{m.date}</td>
                          <td className="py-3 px-4 font-bold text-slate-900">{m.articleNom}</td>
                          <td className="py-3 px-4 text-center">
                            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-black text-[11px]">
                              +{m.quantite} fardeaux
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center font-bold text-slate-700">
                            {(m.quantite * 100).toLocaleString('fr-FR')} pcs
                          </td>
                          <td className="py-3 px-4 text-slate-600 font-medium">{m.responsable || 'Chef de Poste'}</td>
                          <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">{m.motif}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU ONGLET 2 : 5.4 CONTRÔLE QUALITÉ DES DÉFAUTS
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'QUALITE_DEFAUTS' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-indigo-600" />
                Registres des Contrôles Qualité & Gestion des Défauts (Section 5.4)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Surveillance stricte des défauts et seuils non chevauchants : Vert (≤ 3%), Orange (&gt; 3% et ≤ 5%), Rouge (&gt; 5%)
              </p>
            </div>
            <button
              onClick={() => setShowQCModal(true)}
              className="px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs transition-all shadow-md flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nouveau Contrôle Qualité
            </button>
          </div>

          {/* Grille des 6 Typologies de défauts du CDC */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              { type: 'DEFORMATION', label: '1. Déformation', desc: 'Aspiration vide insuffisante ou démoulage hâtif', action: 'Contrôler dépression pompe à vide' },
              { type: 'CASSURE', label: '2. Cassure', desc: 'Fibres courtes ou manque d’amidon/liant', action: 'Augmenter le dosage en carton OCC' },
              { type: 'SURFACE_IRREGULIERE', label: '3. Surface Irrégulière', desc: 'Temps de défibrage pulpeur trop court', action: 'Prolonger le raffinage de 10 min' },
              { type: 'HUMIDITE_RESIDUELLE', label: '4. Humidité Résiduelle', desc: 'Séchage insuffisant ou tapis trop rapide', action: 'Réguler la température à 190°C' },
              { type: 'DEFAUT_EMPILAGE', label: '5. Défaut d’Empilage', desc: 'Guides de fardeleuse désaxés', action: 'Réétalonner la presse d’empilage' },
              { type: 'AUTRE', label: '6. Autre Défaut', desc: 'Taches, corps étrangers ou rognures plastifiées', action: 'Renforcer le tri matière première' }
            ].map(item => (
              <div key={item.type} className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <h4 className="text-xs font-black text-slate-900 mb-1 flex items-center gap-1.5">
                    <Bug className="w-4 h-4 text-amber-600" />
                    {item.label}
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed">{item.desc}</p>
                </div>
                <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-indigo-700 font-bold">
                  Action : {item.action}
                </div>
              </div>
            ))}
          </div>

          {/* Liste des contrôles qualité */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-black uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">N° Contrôle & Date</th>
                    <th className="py-3 px-4">Rapport Associé</th>
                    <th className="py-3 px-4">Quantité Contrôlée</th>
                    <th className="py-3 px-4">Conformes / Rejetées</th>
                    <th className="py-3 px-4">Taux de Rebut</th>
                    <th className="py-3 px-4">Type de Défaut & Cause</th>
                    <th className="py-3 px-4">Action Corrective</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4 text-right">Impression</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {qualityControls.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500 font-semibold">
                        Aucun contrôle qualité enregistré.
                      </td>
                    </tr>
                  ) : (
                    qualityControls.map(qc => (
                      <tr key={qc.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-bold text-slate-900">
                          <div>{qc.numeroControle}</div>
                          <div className="text-[10px] text-slate-400 font-normal">{qc.date} à {qc.heure}</div>
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-700">
                          {qc.rapportProductionId}
                        </td>
                        <td className="py-3 px-4 font-black text-slate-900">
                          {qc.quantiteControlee.toLocaleString()} alv.
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-emerald-700">{qc.quantiteConforme} conf.</span>
                          <span className="text-red-600 ml-1 font-bold">({qc.quantiteRejetee} rejet)</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black ${
                            qc.statutSeuil === 'VERT' ? 'bg-emerald-100 text-emerald-800' :
                            qc.statutSeuil === 'ORANGE' ? 'bg-amber-100 text-amber-800' :
                            'bg-red-100 text-red-800'
                          }`}>
                            {qc.tauxRebut}% ({qc.statutSeuil})
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <strong className="text-slate-900">{qc.typeDefaut}</strong>
                          <div className="text-[10px] text-slate-500 truncate max-w-[180px]">{qc.causeProbable}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-semibold truncate max-w-[200px]">
                          {qc.actionCorrective}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            qc.statutResolution === 'CORRIGE' || qc.statutResolution === 'CLOTURE'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}>
                            {qc.statutResolution}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => exportQualityControlPdf(qc, currentTheme.hex)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[10px] inline-flex items-center gap-1 border border-emerald-200 cursor-pointer shadow-sm transition-all"
                            title="Imprimer la fiche contrôle qualité A4"
                          >
                            <Printer className="w-3 h-3 text-emerald-600" />
                            <span>Fiche A4</span>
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

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU ONGLET 3 : 5.5 INCIDENTS ET ARRÊTS MACHINE
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'INCIDENTS_ARRETS' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Wrench className="w-5 h-5 text-amber-600" />
                Journal des Incidents & Arrêts Non Planifiés (Section 5.5)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Traçabilité des pannes, coupures électriques, bourrages et calcul de l'impact sur la disponibilité
              </p>
            </div>
            <button
              onClick={() => setShowIncidentModal(true)}
              className="px-4 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition-all shadow-md flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Déclarer un Incident Machine
            </button>
          </div>

          {/* Liste des incidents enregistrés */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-black uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">N° Incident & Date</th>
                    <th className="py-3 px-4">Équipement Concerné</th>
                    <th className="py-3 px-4">Nature Incident</th>
                    <th className="py-3 px-4">Durée d'Arrêt</th>
                    <th className="py-3 px-4">Cause Identifiée</th>
                    <th className="py-3 px-4">Mesures Prises</th>
                    <th className="py-3 px-4">Assistance Ext.</th>
                    <th className="py-3 px-4">Impact Alvéoles</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4 text-right">Impression</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {machineIncidents.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500 font-semibold">
                        Aucun incident machine déclaré.
                      </td>
                    </tr>
                  ) : (
                    machineIncidents.map(inc => (
                      <tr key={inc.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-bold text-slate-900">
                          <div>{inc.numeroIncident}</div>
                          <div className="text-[10px] text-slate-400 font-normal">{inc.date} ({inc.heureDebut} - {inc.heureFin})</div>
                        </td>
                        <td className="py-3 px-4 font-black text-slate-800">
                          {inc.equipementConcerne}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 font-bold text-[10px]">
                            {inc.natureIncident}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-black text-red-600">
                          {inc.dureeArretMinutes} min ({inc.dureeArretHeures}h)
                        </td>
                        <td className="py-3 px-4 text-slate-700 truncate max-w-[180px]">
                          {inc.causeIdentifiee}
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-semibold truncate max-w-[180px]">
                          {inc.mesuresPrises}
                        </td>
                        <td className="py-3 px-4">
                          {inc.recoursAssistanceExterieure ? (
                            <span className="text-indigo-600 font-bold">{inc.prestataireNom || 'Oui (Externe)'}</span>
                          ) : (
                            <span className="text-slate-400">Non (Interne)</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-black text-slate-900">
                          -{inc.impactProductionAlveoles.toLocaleString()} alv.
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            inc.statutCloture === 'CLOTURE' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                          }`}>
                            {inc.statutCloture}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => exportMachineIncidentPdf(inc, '#dc2626')}
                            className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-800 font-bold text-[10px] inline-flex items-center gap-1 border border-red-200 cursor-pointer shadow-sm transition-all"
                            title="Imprimer le rapport d'incident machine A4"
                          >
                            <Printer className="w-3 h-3 text-red-600" />
                            <span>Fiche A4</span>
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

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU ONGLET 4 : 5.6 INDICATEURS INDUSTRIELS AUTOMATISÉS
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'INDICATEURS_AUTO' && (
        <div className="space-y-6">
          {/* Sélecteur temporel CDC 5.6 (Journalier, Hebdomadaire, Mensuel) */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Activity className="w-5 h-5 text-indigo-600" />
                Tableau des 7 Indicateurs Industriels Automatisés (Section 5.6)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Calculs automatiques à partir des données de production validées
              </p>
            </div>

            <div className="bg-slate-100 p-1 rounded-2xl flex items-center gap-1 text-xs">
              {(['JOUR', 'SEMAINE', 'MOIS'] as TimeScale[]).map(scale => (
                <button
                  key={scale}
                  onClick={() => setKpiScale(scale)}
                  className={`px-4 py-2 rounded-xl font-black transition-all ${
                    kpiScale === scale
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {scale === 'JOUR' ? 'Journalier' : scale === 'SEMAINE' ? 'Hebdomadaire' : 'Mensuel'}
                </button>
              ))}
            </div>
          </div>

          {/* Les 7 Cartes d'Indicateurs Industriels Officiels du CDC */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Cadence réelle */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">1. Cadence Réelle</div>
              <div className="text-2xl font-black text-slate-900 mt-2">
                {kpiData.cadenceReelle} <span className="text-xs font-bold text-slate-500">alv/h</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Formule : Production totale ÷ heures effectives</p>
              <div className="mt-3 text-[11px] font-bold text-indigo-600">
                Cible CDC : {CADENCE_REELLE_CIBLE} alv/h ({CADENCE_NOMINALE} nominale)
              </div>
            </div>

            {/* 2. Taux de rebut */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">2. Taux de Rebut</div>
              <div className="text-2xl font-black text-slate-900 mt-2 flex items-center gap-2">
                {kpiData.tauxRebut}%
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  kpiData.tauxRebut <= 3 ? 'bg-emerald-100 text-emerald-800' :
                  kpiData.tauxRebut <= 5 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'
                }`}>
                  {kpiData.tauxRebut <= 3 ? 'Vert (≤3%)' : kpiData.tauxRebut <= 5 ? 'Orange (≤5%)' : 'Rouge (>5%)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Formule : Quantité non conforme ÷ production × 100</p>
              <div className="mt-3 text-[11px] text-slate-600 font-semibold">
                Non conformes : {kpiData.nonConforme.toLocaleString()} alv.
              </div>
            </div>

            {/* 3. Rendement matière */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">3. Rendement Matière</div>
              <div className="text-2xl font-black text-slate-900 mt-2">
                {kpiData.rendementMatiere} <span className="text-xs font-bold text-slate-500">alv / kg</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Formule : Alvéoles produites ÷ kg papier consommés</p>
              <div className="mt-3 text-[11px] font-bold text-emerald-700">
                Norme de référence : 35 alv / kg (pâte recyclée)
              </div>
            </div>

            {/* 4. Temps d'arrêt */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">4. Temps d'Arrêt</div>
              <div className="text-2xl font-black text-slate-900 mt-2">
                {kpiData.heuresArret} <span className="text-xs font-bold text-slate-500">heures</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Formule : Somme des durées d'arrêt non planifié</p>
              <div className="mt-3 text-[11px] text-slate-600 font-semibold">
                Heures effectives : {kpiData.heuresEffectives}h
              </div>
            </div>

            {/* 5. Disponibilité machine */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">5. Disponibilité Machine</div>
              <div className="text-2xl font-black text-slate-900 mt-2">
                {kpiData.disponibilite}%
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Formule : (Temps planifié − arrêts) ÷ planifié × 100</p>
              <div className="mt-3 text-[11px] font-bold text-indigo-700">
                Composante clé du TRS / OEE usine
              </div>
            </div>

            {/* 6. Réalisation de la cible */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">6. Réalisation de la Cible</div>
              <div className="text-2xl font-black text-slate-900 mt-2">
                {kpiData.realisationCible}%
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Formule : Production réelle ÷ production cible × 100</p>
              <div className="mt-3 text-[11px] text-slate-600 font-semibold">
                Cible période : {kpiData.prodCible.toLocaleString()} alv.
              </div>
            </div>

            {/* 7. Écart de production */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm sm:col-span-2">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">7. Écart de Production</div>
              <div className={`text-2xl font-black mt-2 ${kpiData.ecartProduction >= 0 ? 'text-emerald-700' : 'text-amber-600'}`}>
                {kpiData.ecartProduction >= 0 ? `+${kpiData.ecartProduction.toLocaleString()}` : kpiData.ecartProduction.toLocaleString()}
                <span className="text-xs font-bold text-slate-500 ml-1.5">alvéoles</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Formule : Production réelle − production cible ({kpiData.prodReelle.toLocaleString()} vs {kpiData.prodCible.toLocaleString()})</p>
            </div>
          </div>

          {/* Section Visuelle TRS / OEE (Disponibilité × Performance × Qualité) */}
          <div className="bg-slate-900 text-white p-6 rounded-3xl border border-slate-800 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="p-2.5 rounded-2xl bg-amber-500 text-slate-950 font-black">
                  <Award className="w-5 h-5" />
                </span>
                <div>
                  <h4 className="text-base font-black tracking-tight">
                    Taux de Rendement Synthétique (TRS / OEE) • Ligne Shuliy
                  </h4>
                  <p className="text-xs text-slate-400">
                    Modèle d'atelier : 1 Seul Shift (8h • Pause 1h = 7h nettes machine) · Du Lundi au Samedi (6j/7)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 font-bold">Standard International :</span>
                <span className="px-3 py-1 rounded-xl bg-slate-800 border border-slate-700 text-amber-400 text-xs font-black">
                  World Class OEE ≥ 85.0%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2">
              {/* Pilier 1 : Disponibilité */}
              <div className="bg-slate-800/80 p-4 rounded-2xl border border-slate-700/80 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">1. Disponibilité Machine</div>
                  <div className="text-2xl font-black text-white mt-1">{kpiData.disponibilite}%</div>
                  <p className="text-[10px] text-slate-400 mt-1">Temps effectif net sur temps planifié (7h)</p>
                </div>
                <div className="w-full bg-slate-700 h-2 rounded-full mt-3 overflow-hidden">
                  <div 
                    className="bg-blue-500 h-full rounded-full transition-all" 
                    style={{ width: `${Math.min(100, kpiData.disponibilite)}%` }} 
                  />
                </div>
              </div>

              {/* Pilier 2 : Performance */}
              <div className="bg-slate-800/80 p-4 rounded-2xl border border-slate-700/80 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">2. Taux de Performance</div>
                  <div className="text-2xl font-black text-white mt-1">{kpiData.performance}%</div>
                  <p className="text-[10px] text-slate-400 mt-1">Cadence réelle vs Cible usine (1 700 alv/h)</p>
                </div>
                <div className="w-full bg-slate-700 h-2 rounded-full mt-3 overflow-hidden">
                  <div 
                    className="bg-indigo-500 h-full rounded-full transition-all" 
                    style={{ width: `${Math.min(100, kpiData.performance)}%` }} 
                  />
                </div>
              </div>

              {/* Pilier 3 : Qualité */}
              <div className="bg-slate-800/80 p-4 rounded-2xl border border-slate-700/80 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">3. Taux de Qualité</div>
                  <div className="text-2xl font-black text-white mt-1">{kpiData.qualite}%</div>
                  <p className="text-[10px] text-slate-400 mt-1">Alvéoles conformes / Total produit</p>
                </div>
                <div className="w-full bg-slate-700 h-2 rounded-full mt-3 overflow-hidden">
                  <div 
                    className="bg-emerald-500 h-full rounded-full transition-all" 
                    style={{ width: `${Math.min(100, kpiData.qualite)}%` }} 
                  />
                </div>
              </div>

              {/* TRS Synthétique Global */}
              <div className="bg-gradient-to-br from-indigo-900 to-slate-900 p-4 rounded-2xl border border-indigo-700 flex flex-col justify-between shadow-lg">
                <div>
                  <div className="text-[11px] font-black text-amber-400 uppercase tracking-wider">TRS / OEE GLOBAL</div>
                  <div className="text-3xl font-black text-white mt-1">{kpiData.trs}%</div>
                  <p className="text-[10px] text-indigo-200 mt-1">Dispo × Perf × Qualité ÷ 10 000</p>
                </div>
                <div className="mt-3">
                  <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase ${
                    kpiData.trs >= 85 ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' :
                    kpiData.trs >= 70 ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' :
                    'bg-red-500/20 text-red-400 border border-red-500/40'
                  }`}>
                    {kpiData.trs >= 85 ? '⭐ World Class (≥85%)' : kpiData.trs >= 70 ? '✓ Conforme Standard' : '⚠️ Sous Surveillance'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU ONGLET 5 : PROCÉDURES OPÉRATIONNELLES A.2.1
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'CHECKLISTS_A21' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Checklist Démarrage */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
              <h3 className="text-sm font-black text-slate-900 mb-2 flex items-center gap-2">
                <Power className="w-4 h-4 text-emerald-600" />
                A.2.1 Démarrage de la Ligne – Check-list
              </h3>
              <p className="text-xs text-slate-500 mb-4">Autorisation de démarrage donnée par le Chef d'équipe uniquement</p>

              <div className="space-y-2.5">
                {[
                  { key: 'alimentationElectrique', label: 'Alimentation électrique active' },
                  { key: 'arriveeEau', label: 'Arrivée d\'eau ouverte' },
                  { key: 'pulpeurPropre', label: 'Pulpeur vide et propre' },
                  { key: 'moulesPositionnes', label: 'Moules propres et correctement positionnés' },
                  { key: 'sechoirVide', label: 'Séchoir vide' },
                  { key: 'epiPortes', label: 'EPI portés par tout le personnel' },
                  { key: 'autorisationChefEquipe', label: 'Autorisation formelle du Chef d\'équipe' }
                ].map(item => (
                  <label key={item.key} className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={(checkDemarrage as any)[item.key]}
                      onChange={e => setCheckDemarrage({ ...checkDemarrage, [item.key]: e.target.checked })}
                      className="w-4 h-4 text-emerald-600 rounded"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Checklist Descente & Fermeture */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
              <h3 className="text-sm font-black text-slate-900 mb-2 flex items-center gap-2">
                <WashingMachine className="w-4 h-4 text-blue-600" />
                Nettoyage, Arrêt Ligne & Fermeture du Site
              </h3>
              <p className="text-xs text-slate-500 mb-4">Procédure obligatoire en fin de quart ou clôture journalière</p>

              <div className="space-y-2.5">
                {[
                  { key: 'arretProgressifMachines', label: 'Arrêt progressif des machines' },
                  { key: 'vidangePartiellePulpeur', label: 'Vidange partielle du pulpeur' },
                  { key: 'nettoyageImmediat', label: 'Nettoyage immédiat des moules et tamis' },
                  { key: 'coupureElectriqueGenerale', label: 'Coupure électrique générale' },
                  { key: 'verrouillagesLocaux', label: 'Verrouillage des locaux' },
                  { key: 'rapportJournalierRempli', label: 'Rapport journalier rempli et partagé' }
                ].map(item => (
                  <label key={item.key} className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={(checkDescente as any)[item.key]}
                      onChange={e => setCheckDescente({ ...checkDescente, [item.key]: e.target.checked })}
                      className="w-4 h-4 text-blue-600 rounded"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU ONGLET 6 : GUIDE COMPLET D'UTILISATION & VALIDATION
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'GUIDE_UTILISATION' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Bannière du guide */}
          <div className="bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 p-6 rounded-3xl text-slate-950 shadow-lg relative overflow-hidden">
            <div className="relative z-10">
              <span className="px-3 py-1 rounded-full text-xs font-black bg-slate-950 text-amber-400 inline-flex items-center gap-1.5 shadow-sm mb-2">
                <BookOpen className="w-3.5 h-3.5" />
                MANUEL OPÉRATIONNEL & GOUVERNANCE INDUSTRIELLE
              </span>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                Comment Valider & Gérer la Productivité au Quotidien
              </h2>
              <p className="text-xs sm:text-sm text-amber-100 font-medium mt-1 max-w-2xl leading-relaxed">
                Organisation industrielle : <strong>1 seul Shift de 8h par jour</strong> • <strong>6 jours sur 7</strong> (Lundi au Samedi = 26 jours ouvrés/mois).
                Capacité cible nominale : <strong>1 700 alvéoles/h</strong> soit <strong>13 600 alvéoles/jour</strong> et <strong>353 600 alvéoles/mois</strong>.
              </p>
            </div>
          </div>

          {/* Cartouche Récapitulatif du Modèle 1 Shift (8h x 6 jours) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-indigo-600" />
                Régime de Travail
              </div>
              <div className="text-xl font-black text-slate-900 mt-2">1 Shift Unique</div>
              <div className="text-xs text-indigo-700 font-bold mt-1">8h effectives / jour</div>
              <p className="text-[11px] text-slate-500 mt-1">Exemple : 08h00 - 16h00 (ou 06h00 - 14h00)</p>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                Semaine d'Exploitation
              </div>
              <div className="text-xl font-black text-slate-900 mt-2">6 jours / semaine</div>
              <div className="text-xs text-emerald-700 font-bold mt-1">26 jours ouvrés / mois</div>
              <p className="text-[11px] text-slate-500 mt-1">Dimanche réservé maintenance préventive</p>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-amber-600" />
                Cible Journalière (8h)
              </div>
              <div className="text-xl font-black text-slate-900 mt-2">13 600 alvéoles</div>
              <div className="text-xs text-amber-700 font-bold mt-1">136 fardeaux de 100</div>
              <p className="text-[11px] text-slate-500 mt-1">Cadence cible : 1 700 alv/h (Rendement 85%)</p>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-600" />
                Papier Journalier
              </div>
              <div className="text-xl font-black text-slate-900 mt-2">≈ 388,5 kg / jour</div>
              <div className="text-xs text-blue-700 font-bold mt-1">Rendement : 35 alv / kg</div>
              <p className="text-[11px] text-slate-500 mt-1">Besoin mensuel (26j) : ≈ 10 100 kg papier</p>
            </div>
          </div>

          {/* Les 5 Étapes du Flux Opérationnel */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
            <h3 className="text-base font-black text-slate-900 mb-4 flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-indigo-600" />
              Cycle Quotidien : Les 5 Étapes de Validation & Pilotage
            </h3>

            <div className="space-y-4">
              
              {/* Étape 1 */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className="w-8 h-8 rounded-xl bg-slate-900 text-white font-black text-sm flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900">
                      Matin : Vérification & Check-list A.2.1 (Avant Démarrage)
                    </h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      L'opérateur ou chef d'équipe ouvre l'onglet <strong>« Procédures A.2.1 »</strong> et valide les 7 points de contrôle :
                      alimentation électrique, arrivée d'eau, propreté du pulpeur, moules et tamis en place, séchoir tunnel vide, port des EPI et visa du Chef.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('CHECKLISTS_A21')}
                  className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs shrink-0 self-start md:self-center"
                >
                  Voir Check-list A.2.1 →
                </button>
              </div>

              {/* Étape 2 */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className="w-8 h-8 rounded-xl bg-slate-900 text-white font-black text-sm flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900">
                      En cours de journée : Contrôle Qualité & Incidents Éventuels
                    </h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      • <strong>Qualité (CDC 5.4) :</strong> En cas de lot douteux, enregistrer un contrôle. Le système applique la règle stricte des seuils non-chevauchants :
                      <span className="inline-block mx-1 font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">Vert ≤ 3%</span>
                      <span className="inline-block mx-1 font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">Orange &gt; 3% et ≤ 5%</span>
                      <span className="inline-block mx-1 font-bold text-red-700 bg-red-50 px-1.5 py-0.5 rounded">Rouge &gt; 5% (Action corrective obligatoire)</span>.<br />
                      • <strong>Arrêt Machine (CDC 5.5) :</strong> Si panne ou bourrage, déclarer l'incident (durée, motif, perte estimée).
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-start md:self-center">
                  <button
                    onClick={() => setActiveTab('QUALITE_DEFAUTS')}
                    className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs"
                  >
                    Qualité →
                  </button>
                  <button
                    onClick={() => setActiveTab('INCIDENTS_ARRETS')}
                    className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs"
                  >
                    Incidents →
                  </button>
                </div>
              </div>

              {/* Étape 3 */}
              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className="w-8 h-8 rounded-xl bg-amber-600 text-white font-black text-sm flex items-center justify-center shrink-0">
                    3
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900">
                      Fin de Journée (16h00) : Saisie de la Fiche de Production
                    </h4>
                    <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                      Cliquer sur <strong>« Nouvelle Fiche de Production »</strong> :
                      <br />• Renseigner les <strong>Heures effectives</strong> (8h - arrêts machine).
                      <br />• Renseigner la <strong>Production totale</strong>, les <strong>Conformes</strong> et les <strong>Rebuts</strong>.
                      <br />• <strong>Règle de Cohérence Mathématique stricte (Section 5.2) :</strong> Total Fabriqué = Conformes + Non Conformes. Si le total diffère, le système bloque la validation sauf dérogation explicite et motivée.
                      <br />• Renseigner la consommation de carton papier (autour de 388 kg pour 13 600 alvéoles).
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    applyScenarioTest1();
                    setShowShiftModal(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shrink-0 self-start md:self-center shadow-md flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Ouvrir Saisie Fiche
                </button>
              </div>

              {/* Étape 4 */}
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white font-black text-sm flex items-center justify-center shrink-0">
                    4
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-emerald-950">
                      Validation & Entrée Automatique en Stock (Automatisme Clé)
                    </h4>
                    <p className="text-xs text-emerald-800 mt-1 leading-relaxed">
                      Quand le Chef d'Équipe ou la Direction clique sur <strong>« Valider & Entrée en Stock »</strong> :
                      <br />✅ Les alvéoles conformes sont <strong>immédiatement ajoutées au Stock de Produits Finis</strong> (en fardeaux de 100).
                      <br />✅ Le carton papier consommé est <strong>automatiquement déduit du stock Matière Première (Pulpeur)</strong>.
                      <br />✅ Une trace immuable est inscrite dans le <strong>Journal d'Audit Log</strong> (date, auteur, quantités).
                      <br />✅ Le rapport est scellé au statut <strong>VALIDE</strong>.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('SUIVI_JOURNALIER')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-black text-xs shrink-0 self-start md:self-center"
                >
                  Voir Fiches Validées →
                </button>
              </div>

              {/* Étape 5 */}
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white font-black text-sm flex items-center justify-center shrink-0">
                    5
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-indigo-950">
                      Pilotage Direction : Onglet « 5.6 Indicateurs Automatisés »
                    </h4>
                    <p className="text-xs text-indigo-800 mt-1 leading-relaxed">
                      Basculer entre vue <strong>Journalière (1 jour)</strong>, <strong>Hebdomadaire (6 jours)</strong> ou <strong>Mensuelle (26 jours)</strong> pour analyser :
                      Cadence réelle vs 1 700 alv/h • Taux de rebut vs 3% • Rendement matière vs 35 alv/kg • TRS / OEE global • Écart de production cumulé.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('INDICATEURS_AUTO')}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs shrink-0 self-start md:self-center"
                >
                  Voir Indicateurs 5.6 →
                </button>
              </div>

            </div>
          </div>

          {/* Règles de Gouvernance et Contrôles Non-Négociables */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-sm">
              <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider mb-2 flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-600" />
                Règles de Cohérence CDC Section 5.2
              </h4>
              <ul className="text-xs text-slate-600 space-y-2">
                <li className="flex items-start gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span><strong>Total = Conformes + Non Conformes :</strong> Aucun écart non déclaré n'est toléré lors de la validation.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span><strong>Conformes ≤ Total :</strong> Il est matériellement impossible de déclarer plus de produits conformes que le total fabriqué.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span><strong>Dérogation formelle :</strong> Tout écart exceptionnel nécessite l'activation de la case « Dérogation » avec justification écrite obligatoire.</span>
                </li>
              </ul>
            </div>

            <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-sm">
              <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider mb-2 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Seuils Qualité & Action Réactive
              </h4>
              <ul className="text-xs text-slate-600 space-y-2">
                <li className="flex items-start gap-2">
                  <span className="text-emerald-600 font-bold">🟢</span>
                  <span><strong>Taux de Rebut ≤ 3% :</strong> Zone verte nominale. Production conforme aux standards qualité.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-600 font-bold">🟠</span>
                  <span><strong>Taux de Rebut &gt; 3% et ≤ 5% :</strong> Zone orange de vigilance. Surveillance accrue des moules et du séchage.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-600 font-bold">🔴</span>
                  <span><strong>Taux de Rebut &gt; 5% :</strong> Zone rouge critique. Déclenchement automatique d'un rapport de non-conformité et arrêt ou réglage immédiat.</span>
                </li>
              </ul>
            </div>
          </div>

        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          MODAL 1 : NOUVELLE FICHE DE PRODUCTION JOURNALIÈRE (CDC 5.1 & 5.2)
          ══════════════════════════════════════════════════════════════════ */}
      {showShiftModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[85dvh] sm:max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            
            {/* Header Modal */}
            <div className="bg-slate-900 text-white p-5 sm:p-6 flex items-center justify-between border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-3">
                <span className="p-2.5 rounded-2xl bg-amber-500 text-slate-950 font-black">
                  <Factory className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base sm:text-lg font-black tracking-tight">Nouvelle Fiche de Production Journalière</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Section 5.1 & Règles de Cohérence 5.2 du Cahier des Charges</p>
                </div>
              </div>
              <button 
                onClick={() => setShowShiftModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            {/* Body Scrollable */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              
              {/* Jeux d'essais CDC Section 14 */}
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-blue-600" />
                  Jeux d'essai du CDC (Section 14) :
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={applyScenarioTest1}
                    className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-[11px] border border-blue-200 transition-all"
                  >
                    Test 1 : 13 600 alv (Rebut 2.94% - Vert)
                  </button>
                  <button
                    type="button"
                    onClick={applyScenarioTest2}
                    className="px-3 py-1.5 rounded-xl bg-red-50 text-red-700 hover:bg-red-100 font-bold text-[11px] border border-red-200 transition-all"
                  >
                    Test 2 : Rebut critique &gt; 5% (Rouge)
                  </button>
                </div>
              </div>

              {formError && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl text-xs font-bold text-red-800 flex items-start gap-2.5 animate-fadeIn">
                  <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>{formError}</div>
                </div>
              )}

              {/* 1. Informations Générales & Temps */}
              <div>
                <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider mb-2.5">
                  1. Identification du Shift & Données de Temps (Lundi au Samedi)
                </h4>

                {/* Bannière de cadrage industriel */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black uppercase">Standard Usine</span>
                    <span className="font-black">1 Seul Shift (8h • Pause 1h) · 1 Seule Équipe · 1 Seule Ligne Shuliy</span>
                  </div>
                  <span className="text-[11px] font-bold text-amber-800">Rythme : Du Lundi au Samedi (6j/sem)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Date effective (Lundi au Samedi)</label>
                    <input
                      type="date"
                      value={newShift.date}
                      onChange={e => setNewShift({ ...newShift, date: e.target.value })}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Shift de Travail (Unique)</label>
                    <input
                      type="text"
                      readOnly
                      value="⭐ Shift Unique Journalier (08h00 - 17h00 • Pause 1h)"
                      className="w-full text-xs p-2.5 rounded-xl border border-amber-300 bg-amber-50/70 font-black text-amber-950 cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Équipe & Responsable (Équipe Unique)</label>
                    <input
                      type="text"
                      value={newShift.responsableShift}
                      onChange={e => setNewShift({ ...newShift, responsableShift: e.target.value })}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 mt-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Démarrage (8h total)</label>
                    <input
                      type="time"
                      value={newShift.heureDemarrage}
                      onChange={e => setNewShift({ ...newShift, heureDemarrage: e.target.value })}
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Fin de Shift</label>
                    <input
                      type="time"
                      value={newShift.heureArret}
                      onChange={e => setNewShift({ ...newShift, heureArret: e.target.value })}
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Pause Repas / Repos</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="4"
                      value={newShift.heuresPause}
                      onChange={e => setNewShift({ ...newShift, heuresPause: Number(e.target.value) })}
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-bold"
                    />
                    <span className="text-[10px] text-slate-400">1h réglementaire</span>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Arrêts Machine Imprévus</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="7"
                      value={newShift.heuresArret}
                      onChange={e => setNewShift({ ...newShift, heuresArret: Number(e.target.value) })}
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-bold"
                    />
                    <span className="text-[10px] text-slate-400">Pannes ou bourrages</span>
                  </div>
                  <div className="bg-indigo-50 p-2 rounded-xl border border-indigo-200 flex flex-col justify-center">
                    <span className="text-[10px] text-indigo-700 font-bold block">Production Machine :</span>
                    <span className="text-sm font-black text-indigo-900">{shiftHeuresFonc}h nettes</span>
                    <span className="text-[9px] text-indigo-600 font-medium">8h - 1h pause - {newShift.heuresArret}h</span>
                  </div>
                </div>

                {/* Rapatriement automatique des incidents/arrêts du jour */}
                {incidentsDuJour.length > 0 && (
                  <div className="mt-3 p-3 bg-amber-50/90 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs animate-fadeIn">
                    <div className="flex items-center gap-2 text-amber-950 font-bold">
                      <Wrench className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>{incidentsDuJour.length} arrêt(s) déclaré(s) le {newShift.date} ({totalHeuresArretDuJour}h d'arrêt cumulées)</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleImportDayIncidents}
                      className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] shadow-xs flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Rapatrier les arrêts</span>
                    </button>
                  </div>
                )}

                {/* Saisie ou précision du motif d'arrêt si arrêt > 0 */}
                {newShift.heuresArret > 0 && (
                  <div className="mt-3 animate-fadeIn">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Motif des arrêts machine (CDC 5.1 & 5.5)
                    </label>
                    <input
                      type="text"
                      value={newShift.motifArret}
                      onChange={e => setNewShift({ ...newShift, motifArret: e.target.value })}
                      placeholder="Ex: Nettoyage buses séchoir (30 min), Bourrage mouleuse (15 min)..."
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-bold"
                    />
                  </div>
                )}
              </div>

              {/* 2. Quantités Produites & Règle de Cohérence 5.2 */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                    2. Quantités Fabriquées & Règle de Cohérence (CDC 5.2)
                  </h4>
                  <span className={`text-[11px] font-black px-2 py-0.5 rounded-lg ${
                    isCoherenceQuantites ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                  }`}>
                    {isCoherenceQuantites ? '✓ Total = Conforme + Non conforme' : '⚠️ Incohérence Total ≠ Conforme + Rebuts'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Production Totale Fabriquée
                    </label>
                    <input
                      type="number"
                      value={newShift.quantiteTotaleFabriquee}
                      onChange={e => setNewShift({ ...newShift, quantiteTotaleFabriquee: Number(e.target.value) })}
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-black text-slate-900"
                      required
                    />
                    <span className="text-[10px] text-slate-500 mt-1 block">Saisie réelle globale</span>
                  </div>

                  <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                    <label className="block text-[11px] font-bold text-emerald-900 mb-1">
                      Quantité Conforme (Unités)
                    </label>
                    <input
                      type="number"
                      value={newShift.quantiteConforme}
                      onChange={e => setNewShift({ ...newShift, quantiteConforme: Number(e.target.value) })}
                      className="w-full text-xs p-2 rounded-xl border border-emerald-300 bg-white font-black text-emerald-800"
                      required
                    />
                    <span className="text-[10px] text-emerald-700 mt-1 block">
                      = {Math.floor(newShift.quantiteConforme / 100)} fardeaux de 100
                    </span>
                  </div>

                  <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200">
                    <label className="block text-[11px] font-bold text-amber-900 mb-1">
                      Quantité Non Conforme
                    </label>
                    <input
                      type="number"
                      value={newShift.quantiteNonConforme}
                      onChange={e => setNewShift({ ...newShift, quantiteNonConforme: Number(e.target.value) })}
                      className="w-full text-xs p-2 rounded-xl border border-amber-300 bg-white font-black text-amber-800"
                      required
                    />
                    <span className="text-[10px] text-amber-800 mt-1 block">
                      Taux calculé : <strong>{formTauxRebut}% ({formStatutRebut})</strong>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Mise en Rebut (Pulpeur)</label>
                    <input
                      type="number"
                      value={newShift.quantiteMiseEnRebut}
                      onChange={e => setNewShift({ ...newShift, quantiteMiseEnRebut: Number(e.target.value) })}
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Quantité Réutilisable</label>
                    <input
                      type="number"
                      value={newShift.quantiteReutilisable}
                      onChange={e => setNewShift({ ...newShift, quantiteReutilisable: Number(e.target.value) })}
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Papier Consommé (kg)</label>
                    <input
                      type="number"
                      value={newShift.papierCartonConsommeKg}
                      onChange={e => setNewShift({ ...newShift, papierCartonConsommeKg: Number(e.target.value) })}
                      className="w-full text-xs p-2 rounded-xl border border-slate-300 bg-white font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Dérogation Autorisée (CDC 5.2) */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={newShift.derogationAccordee}
                    onChange={e => setNewShift({ ...newShift, derogationAccordee: e.target.checked })}
                    className="w-4 h-4 rounded text-amber-600"
                  />
                  <span>Autoriser une dérogation exceptionnelle de validation</span>
                </label>
                {newShift.derogationAccordee && (
                  <div className="mt-2 animate-fadeIn">
                    <label className="block text-[10px] font-black text-amber-800 uppercase tracking-wider mb-1">
                      Motif obligatoire de dérogation (Section 5.2 du CDC) :
                    </label>
                    <input
                      type="text"
                      value={newShift.motifDerogation}
                      onChange={e => setNewShift({ ...newShift, motifDerogation: e.target.value })}
                      placeholder="Ex: Écart de 50 alvéoles dû au calibrage du compteur rotatif"
                      className="w-full text-xs p-2 rounded-xl border border-amber-300 bg-white font-bold"
                      required
                    />
                  </div>
                )}
              </div>

              {/* 4. Observations */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Observations opérationnelles</label>
                <textarea
                  rows={2}
                  value={newShift.observations}
                  onChange={e => setNewShift({ ...newShift, observations: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 bg-white font-medium"
                />
              </div>

            </div>

            {/* Footer Modal avec boutons d'états (Brouillon / Validation) */}
            <div className="sticky bottom-0 bg-white/95 backdrop-blur-md p-3 pb-4 sm:p-5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0 z-20 mt-auto">
              <button
                type="button"
                onClick={() => handleSaveShift('BROUILLON')}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs transition-colors"
              >
                Enregistrer en Brouillon Provisoire
              </button>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => handleSaveShift('SOUMIS_VALIDATION')}
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors"
                >
                  Soumettre pour Validation
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveShift('VALIDE')}
                  className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md transition-colors flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Valider & Entrée en Stock
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          MODAL 2 : NOUVEAU CONTRÔLE QUALITÉ (CDC 5.4)
          ══════════════════════════════════════════════════════════════════ */}
      {showQCModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <span className="p-2.5 rounded-2xl bg-indigo-600 text-white font-black">
                  <ShieldAlert className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">Nouveau Contrôle Qualité Alvéoles</h3>
                  <p className="text-xs text-slate-500">Section 5.4 du Cahier des Charges • Typologie des défauts</p>
                </div>
              </div>
              <button onClick={() => setShowQCModal(false)} className="text-slate-400 p-2">✕</button>
            </div>

            <form onSubmit={handleSaveQC} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={newQC.date}
                    onChange={e => setNewQC({ ...newQC, date: e.target.value })}
                    className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Heure</label>
                  <input
                    type="time"
                    value={newQC.heure}
                    onChange={e => setNewQC({ ...newQC, heure: e.target.value })}
                    className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Type de Défaut (CDC 5.4)</label>
                <select
                  value={newQC.typeDefaut}
                  onChange={e => setNewQC({ ...newQC, typeDefaut: e.target.value as DefautQualiteType })}
                  className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                >
                  <option value="DEFORMATION">1. Déformation de l'alvéole</option>
                  <option value="CASSURE">2. Cassure / Bords fragiles</option>
                  <option value="SURFACE_IRREGULIERE">3. Surface Irrégulière / Grumeaux</option>
                  <option value="HUMIDITE_RESIDUELLE">4. Humidité Résiduelle Excessive</option>
                  <option value="DEFAUT_EMPILAGE">5. Défaut d'Empilage / Calage</option>
                  <option value="AUTRE">6. Autre Défaut à préciser</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Quantité Contrôlée</label>
                  <input
                    type="number"
                    value={newQC.quantiteControlee}
                    onChange={e => setNewQC({ ...newQC, quantiteControlee: Number(e.target.value) })}
                    className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Conformes</label>
                  <input
                    type="number"
                    value={newQC.quantiteConforme}
                    onChange={e => setNewQC({ ...newQC, quantiteConforme: Number(e.target.value) })}
                    className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Rejetées</label>
                  <input
                    type="number"
                    value={newQC.quantiteRejetee}
                    onChange={e => setNewQC({ ...newQC, quantiteRejetee: Number(e.target.value) })}
                    className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Cause Probable</label>
                <input
                  type="text"
                  value={newQC.causeProbable}
                  onChange={e => setNewQC({ ...newQC, causeProbable: e.target.value })}
                  className="w-full text-xs p-2 rounded-xl border border-slate-300 font-semibold"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Action Corrective</label>
                <input
                  type="text"
                  value={newQC.actionCorrective}
                  onChange={e => setNewQC({ ...newQC, actionCorrective: e.target.value })}
                  className="w-full text-xs p-2 rounded-xl border border-slate-300 font-semibold"
                  required
                />
              </div>

              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-end gap-2 z-20 mt-auto">
                <button
                  type="button"
                  onClick={() => setShowQCModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md"
                >
                  Enregistrer le Contrôle Qualité
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          MODAL 3 : DÉCLARATION INCIDENT MACHINE (CDC 5.5)
          ══════════════════════════════════════════════════════════════════ */}
      {showIncidentModal && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <span className="p-2.5 rounded-2xl bg-amber-500 text-slate-950 font-black">
                  <Wrench className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">Fiche d'Incident & Arrêt Machine</h3>
                  <p className="text-xs text-slate-500">Section 5.5 du Cahier des Charges • Traçabilité disponibilité</p>
                </div>
              </div>
              <button onClick={() => setShowIncidentModal(false)} className="text-slate-400 p-2">✕</button>
            </div>

            <form onSubmit={handleSaveIncident} className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={newIncident.date}
                    onChange={e => setNewIncident({ ...newIncident, date: e.target.value })}
                    className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Heure Début</label>
                  <input
                    type="time"
                    value={newIncident.heureDebut}
                    onChange={e => setNewIncident({ ...newIncident, heureDebut: e.target.value })}
                    className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Heure Fin</label>
                  <input
                    type="time"
                    value={newIncident.heureFin}
                    onChange={e => setNewIncident({ ...newIncident, heureFin: e.target.value })}
                    className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Équipement Concerné</label>
                <input
                  type="text"
                  value={newIncident.equipementConcerne}
                  onChange={e => setNewIncident({ ...newIncident, equipementConcerne: e.target.value })}
                  placeholder="Ex: Mouleuse Rotative, Séchoir Tunnel, Pompe à vide..."
                  className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Nature de l'Incident (CDC 5.5)</label>
                <select
                  value={newIncident.natureIncident}
                  onChange={e => setNewIncident({ ...newIncident, natureIncident: e.target.value as IncidentNatureType })}
                  className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                >
                  <option value="COUPURE_ELECTRIQUE">Coupure électrique</option>
                  <option value="RUPTURE_MATIERE_PREMIERE">Rupture de matière première</option>
                  <option value="BLOCAGE_MACHINE">Blocage machine / Bourrage</option>
                  <option value="DERIVE_QUALITE">Dérive qualité / Réglage</option>
                  <option value="PANNE_MECANIQUE">Panne mécanique</option>
                  <option value="PANNE_HYDRAULIQUE_VIDE">Panne pompe à vide ou circuit hydraulique</option>
                  <option value="AUTRE">Autre incident</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Cause Identifiée ou Présumée</label>
                <input
                  type="text"
                  value={newIncident.causeIdentifiee}
                  onChange={e => setNewIncident({ ...newIncident, causeIdentifiee: e.target.value })}
                  className="w-full text-xs p-2 rounded-xl border border-slate-300 font-semibold"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Mesures Prises</label>
                <input
                  type="text"
                  value={newIncident.mesuresPrises}
                  onChange={e => setNewIncident({ ...newIncident, mesuresPrises: e.target.value })}
                  className="w-full text-xs p-2 rounded-xl border border-slate-300 font-semibold"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Perte Estimée (Alvéoles)</label>
                  <input
                    type="number"
                    value={newIncident.impactProductionAlveoles}
                    onChange={e => setNewIncident({ ...newIncident, impactProductionAlveoles: Number(e.target.value) })}
                    className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Responsable Résolution</label>
                  <input
                    type="text"
                    value={newIncident.responsableResolution}
                    onChange={e => setNewIncident({ ...newIncident, responsableResolution: e.target.value })}
                    className="w-full text-xs p-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-end gap-2 z-20 mt-auto">
                <button
                  type="button"
                  onClick={() => setShowIncidentModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-md"
                >
                  Enregistrer l'Incident Machine
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4 : CONSULTATION DÉTAILLÉE D'UNE FICHE */}
      {viewingShift && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 max-h-[85dvh] sm:max-h-[90vh] overflow-y-auto overscroll-contain flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900">{viewingShift.numeroRapport || viewingShift.id}</h3>
              <button onClick={() => setViewingShift(null)} className="text-slate-400 p-1">✕</button>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Date & Organisation :</span>
                <strong>{viewingShift.date} · Shift Unique 8h (Pause 1h)</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Ligne de Production :</span>
                <strong>{viewingShift.ligneProduction || 'Ligne Unique Shuliy 4 Faces'}</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Équipe & Responsable :</span>
                <strong>{viewingShift.responsableShift || 'Équipe Unique (Amadou Bâ)'}</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Temps Machine :</span>
                <strong>{viewingShift.heuresPlanifiees || 8}h présence (Pause {viewingShift.heuresPause ?? 1}h) → {viewingShift.heuresFonctionnement}h nettes</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Production Conforme :</span>
                <strong className="text-emerald-700">{viewingShift.alvéolesConformes.toLocaleString()} alv ({viewingShift.fardeauxEmballes} fardeaux)</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Taux de Rebut :</span>
                <strong className="text-red-600">{viewingShift.rebutsPourcentage}%</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Cadence Réelle :</span>
                <strong>{viewingShift.cadenceHoraireReelle} alv/h</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Papier Consommé :</span>
                <strong>{viewingShift.papierCartonConsommeKg} kg</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Statut Validation :</span>
                <strong className="text-emerald-700">✓ {viewingShift.statutValidation || 'VALIDE'}</strong>
              </div>
              {viewingShift.motifDerogation && (
                <div className="p-2.5 rounded-xl bg-amber-50 text-amber-900 text-[11px] font-bold">
                  Motif Dérogation : {viewingShift.motifDerogation}
                </div>
              )}
            </div>
            <div className="sticky bottom-0 bg-white/95 backdrop-blur-md pt-3 pb-4 sm:pb-2 border-t border-slate-100 flex items-center justify-between gap-2 z-20 mt-auto">
              <button
                type="button"
                onClick={() => exportFicheJournalierePdf(viewingShift, currentTheme.hex)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimer Fiche Officielle (PDF)</span>
              </button>
              <button
                onClick={() => setViewingShift(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          CONTENU ONGLET 7 : MAINTENANCE PRÉVENTIVE (ANNEXE A CDC)
          ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'MAINTENANCE_PREV' && (
        <div className="space-y-6">
          {/* Bandeau header */}
          <div className="bg-gradient-to-r from-orange-900 via-orange-800 to-amber-900 p-5 rounded-3xl text-white shadow-xl">
            <div className="flex items-center gap-3 mb-1">
              <Wrench className="w-6 h-6 text-orange-300" />
              <h3 className="text-xl font-black tracking-tight">Maintenance Préventive – Équipements Critiques</h3>
            </div>
            <p className="text-xs text-orange-200 max-w-3xl">
              Conformément à l'Annexe A du Cahier des Charges, le remplacement des moules et grilles tamis rotatives est déclenché tous les 500h de fonctionnement cumulé. La checklist dimanche doit être signée avant toute reprise de production.
            </p>
          </div>

          {/* Compteurs d'heures machines */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Moules */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-black text-slate-400 uppercase tracking-wider mb-0.5">Jeu de Moules Rotatifs</div>
                  <div className={`text-4xl font-black ${ heuresMoules >= 500 ? 'text-red-600' : heuresMoules >= 400 ? 'text-amber-600' : 'text-slate-900'}`}>
                    {heuresMoules.toLocaleString('fr-FR')}
                    <span className="text-base font-bold text-slate-500 ml-1">h</span>
                  </div>
                </div>
                <div className={`w-16 h-16 rounded-2xl flex flex-col items-center justify-center font-black text-xs ${
                  heuresMoules >= 500 ? 'bg-red-100 text-red-700' :
                  heuresMoules >= 400 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
                }`}>
                  <span className="text-2xl">{heuresMoules >= 500 ? '🔴' : heuresMoules >= 400 ? '🟡' : '🟢'}</span>
                  <span className="text-[9px] mt-0.5">{heuresMoules >= 500 ? 'REMPLACEMENT' : `${500 - heuresMoules}h restant`}</span>
                </div>
              </div>
              {/* Progress bar */}
              <div className="space-y-1.5">
                <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-3 rounded-full transition-all ${ heuresMoules >= 500 ? 'bg-red-500' : heuresMoules >= 400 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                    style={{ width: `${Math.min(100, (heuresMoules / 500) * 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-400 font-semibold">
                  <span>0h</span>
                  <span className="text-amber-600">400h ⚠️</span>
                  <span className="text-red-600">500h 🔴 (Remplacement)</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={9999}
                  placeholder="Ajouter des heures..."
                  className="flex-1 text-xs p-2.5 rounded-xl border border-slate-200 font-bold"
                  id="add-hrs-moules"
                />
                <button
                  onClick={() => {
                    const input = document.getElementById('add-hrs-moules') as HTMLInputElement;
                    const val = Number(input.value);
                    if (val > 0) {
                      void updateMaintenanceCounter('heuresMoules', heuresMoules + val);
                      input.value = '';
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition-all"
                >
                  + Ajouter
                </button>
                <button
                  onClick={() => {
                    if (window.confirm('Remettre le compteur Moules à 0 après remplacement ?')) {
                      void updateMaintenanceCounter('heuresMoules', 0);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold border border-red-200"
                >
                  Réinitialiser
                </button>
              </div>
              {heuresMoules >= 500 && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-bold text-red-800">
                  🔴 ALERTE : Remplacement des moules obligatoire ! (Seuil CDC Annexe A : 500h)
                </div>
              )}
            </div>

            {/* Grilles / Tamis Rotatifs Vacuum */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-black text-slate-400 uppercase tracking-wider mb-0.5">Grilles Tamis Rotatifs Vacuum</div>
                  <div className={`text-4xl font-black ${ heuresTamis >= 500 ? 'text-red-600' : heuresTamis >= 400 ? 'text-amber-600' : 'text-slate-900'}`}>
                    {heuresTamis.toLocaleString('fr-FR')}
                    <span className="text-base font-bold text-slate-500 ml-1">h</span>
                  </div>
                </div>
                <div className={`w-16 h-16 rounded-2xl flex flex-col items-center justify-center font-black text-xs ${
                  heuresTamis >= 500 ? 'bg-red-100 text-red-700' :
                  heuresTamis >= 400 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
                }`}>
                  <span className="text-2xl">{heuresTamis >= 500 ? '🔴' : heuresTamis >= 400 ? '🟡' : '🟢'}</span>
                  <span className="text-[9px] mt-0.5">{heuresTamis >= 500 ? 'REMPLACEMENT' : `${500 - heuresTamis}h restant`}</span>
                </div>
              </div>
              {/* Progress bar */}
              <div className="space-y-1.5">
                <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-3 rounded-full transition-all ${ heuresTamis >= 500 ? 'bg-red-500' : heuresTamis >= 400 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                    style={{ width: `${Math.min(100, (heuresTamis / 500) * 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-400 font-semibold">
                  <span>0h</span>
                  <span className="text-amber-600">400h ⚠️</span>
                  <span className="text-red-600">500h 🔴 (Remplacement)</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={9999}
                  placeholder="Ajouter des heures..."
                  className="flex-1 text-xs p-2.5 rounded-xl border border-slate-200 font-bold"
                  id="add-hrs-tamis"
                />
                <button
                  onClick={() => {
                    const input = document.getElementById('add-hrs-tamis') as HTMLInputElement;
                    const val = Number(input.value);
                    if (val > 0) {
                      void updateMaintenanceCounter('heuresTamis', heuresTamis + val);
                      input.value = '';
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition-all"
                >
                  + Ajouter
                </button>
                <button
                  onClick={() => {
                    if (window.confirm('Remettre le compteur Tamis à 0 après remplacement ?')) {
                      void updateMaintenanceCounter('heuresTamis', 0);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold border border-red-200"
                >
                  Réinitialiser
                </button>
              </div>
              {heuresTamis >= 500 && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-bold text-red-800">
                  🔴 ALERTE : Remplacement des grilles tamis obligatoire ! (Seuil CDC Annexe A : 500h)
                </div>
              )}
            </div>
          </div>

          {/* Checklist Entretien Dimanche (Annexe A) */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
            <h3 className="text-sm font-black text-slate-900 mb-1 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-orange-600" />
              Protocole Dimanche – Entretien Hebdomadaire Complet (Annexe A du CDC)
            </h3>
            <p className="text-xs text-slate-500 mb-5">
              À effectuer chaque dimanche (jour de non-production). La checklist doit être complétée et signée par le Chef d'Équipe avant le redémarrage du lundi.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5">
              {([
                { key: 'graissageRoulements', label: 'Graissage complet des roulements (Centrale Graissage)' },
                { key: 'nettoyageBusePate', label: 'Nettoyage et débouchage des buses de pâte' },
                { key: 'detartrageBruleur', label: 'Détartrage du brûleur et contrôle du débit gaz' },
                { key: 'controleGrilesVacuum', label: 'Contrôle et nettoyage des grilles tamis vacuum' },
                { key: 'verificationCourrois', label: 'Vérification tension courroies et chaînes de transmission' },
                { key: 'vidangeCircuitEau', label: 'Vidange partielle circuit eau / contrôle qualité eau recyclée' },
                { key: 'controlePressingOrganes', label: 'Contrôle pressage : inspection des organes d\'essorage' },
                { key: 'signatureChefEquipe', label: '✅ Validation et signature du Chef d\'Équipe Production' },
              ] as { key: keyof typeof checklistDimanche; label: string }[]).map(item => (
                <label key={item.key} className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                  checklistDimanche[item.key] 
                    ? 'bg-emerald-50 border-emerald-200' 
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}>
                  <input
                    type="checkbox"
                    checked={checklistDimanche[item.key]}
                    onChange={e => setChecklistDimanche({ ...checklistDimanche, [item.key]: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-600 mt-0.5 shrink-0"
                  />
                  <span className={`text-xs font-bold ${ checklistDimanche[item.key] ? 'text-emerald-800 line-through decoration-emerald-500/60' : 'text-slate-800'}`}>
                    {item.label}
                  </span>
                </label>
              ))}
            </div>

            {/* Notes de maintenance */}
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-700">Notes et Observations de Maintenance</label>
              <textarea
                rows={3}
                value={maintenanceNotes}
                onChange={e => setMaintenanceNotes(e.target.value)}
                placeholder="Ex: Remplacement joint brûleur N°2, commande pièces en attente..."
                className="w-full text-xs p-3 rounded-xl border border-slate-200 bg-slate-50 font-medium resize-none"
              />
            </div>

            <div className="flex items-center justify-between mt-4 pt-4 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-500">
                {Object.values(checklistDimanche).filter(Boolean).length} / {Object.keys(checklistDimanche).length} éléments validés
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const allDone = Object.values(checklistDimanche).every(Boolean);
                    if (!allDone) {
                      alert('Veuillez cocher tous les éléments de la checklist avant de valider.');
                      return;
                    }
                    const dateStr = new Date().toISOString().split('T')[0];
                    db.auditLogs.add({
                      id: `maint-${Date.now()}`,
                      timestamp: new Date().toISOString(),
                      userNom: 'Chef d\'Équipe Production',
                      userRole: 'RESPONSABLE_PRODUCTION',
                      action: 'VALIDATION_MAINTENANCE_PREVENTIVE',
                      entite: 'PRODUCTION',
                      description: `Checklist dimanche validée (${dateStr}) : ${maintenanceNotes || 'RAS – Entretien standard effectué.'}`
                    });
                    // Reset
                    setChecklistDimanche(Object.fromEntries(Object.keys(checklistDimanche).map(k => [k, false])) as any);
                    setMaintenanceNotes('');
                    alert('✅ Protocole dimanche validé et enregistré dans le journal d\'audit.');
                  }}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-black text-xs shadow-md active:scale-95"
                >
                  ✅ Valider le Protocole Dimanche
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL NOUVELLE EXPRESSION DE BESOINS (PRODUCTION) ── */}
      {showExpressionModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-amber-100 text-amber-800">
                  <ClipboardList className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Nouvelle Expression des Besoins</h3>
                  <p className="text-xs text-slate-500">Approvisionnement Ligne Shuliy (Étape 2)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExpressionModal(false)}
                className="text-slate-400 hover:text-slate-600 p-2 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateExpressionBesoin} className="mt-4 space-y-4">
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                <span className="font-black flex items-center gap-1 text-[11px] text-amber-900">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                  Règle de Production :
                </span>
                <p className="text-[11px] leading-relaxed">
                  Cette demande sera transmise au <strong>Magasinier</strong> pour validation physique et déstockage. Le bon provisoire d'expression des besoins peut être imprimé ou téléchargé dès validation.
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Catégorie de Besoin *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setExpressionForm(prev => ({
                        ...prev,
                        categorie: 'MATIERE_PREMIERE',
                        mpId: 'mp-occ-01',
                        mpNom: 'Balles Cartons Recyclés OCC 100%',
                        unite: 'Kg',
                        destinationLigne: 'Hydrapulpeur Shuliy (Alimentation continue)'
                      }));
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      expressionForm.categorie === 'MATIERE_PREMIERE'
                        ? 'bg-amber-500 text-white border-amber-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    📦 Matière Première (Cartons / Papiers)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpressionForm(prev => ({
                        ...prev,
                        categorie: 'ADDITIF',
                        mpId: 'mp-amidon-cat-04',
                        mpNom: 'Amidon Cationique (Résistance & Rétention)',
                        unite: 'Kg',
                        destinationLigne: 'Cuve d\'Homogénéisation Shuliy (Dosage)'
                      }));
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      expressionForm.categorie === 'ADDITIF'
                        ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    🧪 Additif Chimique / Eau
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Désignation de la Matière / Additif *</label>
                {expressionForm.categorie === 'MATIERE_PREMIERE' ? (
                  <select
                    value={expressionForm.mpId}
                    onChange={e => {
                      const id = e.target.value;
                      const nom = id === 'mp-occ-01' ? 'Balles Cartons Recyclés OCC 100%' :
                        id === 'mp-kraft-02' ? 'Chutes & Rognures Kraft Pur' : 'Vieux Papiers & Journaux Recyclés';
                      setExpressionForm(prev => ({ ...prev, mpId: id, mpNom: nom }));
                    }}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="mp-occ-01">Balles Cartons Recyclés OCC 100%</option>
                    <option value="mp-kraft-02">Chutes & Rognures Kraft Pur</option>
                    <option value="mp-journaux-03">Vieux Papiers & Journaux Recyclés</option>
                  </select>
                ) : (
                  <select
                    value={expressionForm.mpId}
                    onChange={e => {
                      const id = e.target.value;
                      const nom = id === 'mp-amidon-cat-04' ? 'Amidon Cationique (Résistance & Rétention)' :
                        id === 'mp-akd-03' ? 'Résine Hydrofuge AKD (Agent imperméabilisant)' :
                        id === 'mp-cmc-05' ? 'Carboxyméthylcellulose CMC (Liant structurel)' :
                        id === 'mp-talc-06' ? 'Talc Industriel Fin 3000 mesh (Lissage & Charge)' :
                        id === 'mp-defoamer-07' ? 'Anti-Mousse Défoamer Silicosé' :
                        'Eau Industrielle de Procédé';
                      const unite = (id === 'mp-eau-08' || id === 'mp-defoamer-07') ? 'Litre' : 'Kg';
                      setExpressionForm(prev => ({ ...prev, mpId: id, mpNom: nom, unite }));
                    }}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="mp-amidon-cat-04">Amidon Cationique (Résistance & Rétention)</option>
                    <option value="mp-akd-03">Résine Hydrofuge AKD (Agent imperméabilisant)</option>
                    <option value="mp-cmc-05">Carboxyméthylcellulose CMC (Liant structurel)</option>
                    <option value="mp-talc-06">Talc Industriel Fin 3000 mesh (Lissage & Charge)</option>
                    <option value="mp-defoamer-07">Anti-Mousse Défoamer Silicosé</option>
                    <option value="mp-eau-08">Eau Industrielle de Procédé</option>
                  </select>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Quantité Demandée ({expressionForm.unite}) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={expressionForm.quantiteKgDemandee}
                    onChange={e => setExpressionForm(prev => ({ ...prev, quantiteKgDemandee: Number(e.target.value) }))}
                    className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300 bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Organisation du Shift *</label>
                  <select
                    value={expressionForm.shift}
                    onChange={e => setExpressionForm(prev => ({ ...prev, shift: e.target.value as ShiftType }))}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="SHIFT_UNIQUE_JOURNEE">Shift Unique (08h00 – 17h00)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Destination de la Matière sur Ligne *</label>
                <input
                  type="text"
                  value={expressionForm.destinationLigne}
                  onChange={e => setExpressionForm(prev => ({ ...prev, destinationLigne: e.target.value }))}
                  className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Chef Demandeur *</label>
                  <input
                    type="text"
                    value={expressionForm.demandeurNom}
                    onChange={e => setExpressionForm(prev => ({ ...prev, demandeurNom: e.target.value }))}
                    className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300 bg-slate-50"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Statut Initial</label>
                  <span className="w-full text-xs font-bold p-2.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 block text-center">
                    En attente validation magasin
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Motif / Justification du Besoin</label>
                <input
                  type="text"
                  value={expressionForm.motifBesoins}
                  onChange={e => setExpressionForm(prev => ({ ...prev, motifBesoins: e.target.value }))}
                  className="w-full text-xs font-medium p-2.5 rounded-xl border border-slate-300 bg-white"
                  placeholder="Ex: Approvisionnement shift unique pour lot 11 900 alvéoles"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowExpressionModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-600 font-bold text-xs hover:bg-slate-50 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-md transition-all cursor-pointer active:scale-95"
                >
                  Transmettre au Magasinier & Imprimer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL CONFIRMATION IMPRESSION DEMANDE DE SORTIE ── */}
      <PrintConfirmModal
        isOpen={!!pendingPrintDemande}
        title="Expression des Besoins Transmise au Magasin"
        subtitle="Votre demande a été enregistrée avec succès. Vous pouvez imprimer ou télécharger le justificatif d'émission."
        reference={pendingPrintDemande?.numeroDemande}
        dateHeure={pendingPrintDemande ? `${pendingPrintDemande.date} à ${pendingPrintDemande.heure}` : undefined}
        details={pendingPrintDemande ? `${pendingPrintDemande.quantiteKgDemandee} ${pendingPrintDemande.mpNom.toLowerCase().includes('eau') || pendingPrintDemande.mpNom.toLowerCase().includes('mousse') ? 'L' : 'kg'} de ${pendingPrintDemande.mpNom} vers ${pendingPrintDemande.ligneProduction}` : undefined}
        onPrint={() => {
          if (!pendingPrintDemande) return;
          exportBonSortieProductionPdf({
            numeroDemande: pendingPrintDemande.numeroDemande,
            date: pendingPrintDemande.date,
            heure: pendingPrintDemande.heure,
            mpNom: pendingPrintDemande.mpNom,
            quantite: pendingPrintDemande.quantiteKgDemandee,
            unite: pendingPrintDemande.mpNom.toLowerCase().includes('eau') || pendingPrintDemande.mpNom.toLowerCase().includes('mousse') ? 'Litre' : 'Kg',
            shift: pendingPrintDemande.shift,
            ligneProduction: pendingPrintDemande.ligneProduction,
            demandeurNom: pendingPrintDemande.demandeurNom,
            demandeurPoste: 'Chef d\'Équipe / Responsable de Production',
            motifBesoins: pendingPrintDemande.motifBesoins,
            statut: pendingPrintDemande.statut
          });
        }}
        onClose={() => setPendingPrintDemande(null)}
        printButtonText="Imprimer / Télécharger la Fiche A4"
      />

    </div>
  );
};
