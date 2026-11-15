import React, { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { 
  DailyOperationalSheetRecord, DailyFicheType, ShiftType, 
  MachineIncidentRecord, IncidentNatureType 
} from '../../types';
import { exportFicheOperationnellePdf } from '../../services/pdfExport';
import { 
  FileText, CheckCircle2, AlertCircle, Plus, Printer, 
  Trash2, Eye, ShieldCheck, ChevronRight, Layers, Droplets, 
  Settings, Flame, Package, Sparkles, Check, Clock, User,
  AlertTriangle, Wrench, Lock, ArrowRight, ShieldAlert,
  FlameKindling, CheckCheck, Info
} from 'lucide-react';

export const FichesOperationnellesSection: React.FC = () => {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const currentTimeStr = useMemo(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }, []);

  const allFiches = useLiveQuery(() => db.dailyOperationalSheets.orderBy('date').reverse().toArray()) || [];
  const allIncidents = useLiveQuery(() => db.machineIncidents.orderBy('date').reverse().toArray()) || [];

  // Onglet de fiche actif : FICHE 1 à 6
  const [selectedFicheType, setSelectedFicheType] = useState<DailyFicheType>('FICHE_1_RECEPTION_TRI');
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>(todayStr);
  const [showIncidentsPanel, setShowIncidentsPanel] = useState<boolean>(false);

  // Configuration des 6 fiches en ordre séquentiel strict
  const fichesConfig: Record<DailyFicheType, { 
    titre: string; 
    titreCourt: string;
    num: string; 
    stepIndex: number;
    icone: React.FC<any>; 
    description: string;
    equipementParDefaut: string;
  }> = {
    FICHE_1_RECEPTION_TRI: {
      titre: 'Expression de Besoins & Approvisionnement Ligne',
      titreCourt: '1. Expression de Besoins',
      num: 'FICHE 1',
      stepIndex: 1,
      icone: Layers,
      description: 'Expression des besoins journaliers en papier et additifs, validation sortie magasin et mise à disposition pulpeur.',
      equipementParDefaut: 'Magasin Matières Premières & Zone tampon alimentation pulpeur'
    },
    FICHE_2_PULPAGE: {
      titre: 'Pulpage & Préparation de la Pâte',
      titreCourt: '2. Pulpage & Pâte',
      num: 'FICHE 2',
      stepIndex: 2,
      icone: Droplets,
      description: 'Dosage papier, volume d’eau, additifs chimiques et contrôle de l’homogénéité.',
      equipementParDefaut: 'Hydrapulpeur haute consistance 5m³ & Pompe de refoulement'
    },
    FICHE_3_MOULAGE: {
      titre: 'Moulage des Alvéoles Shuliy',
      titreCourt: '3. Moulage Shuliy',
      num: 'FICHE 3',
      stepIndex: 3,
      icone: Settings,
      description: 'Suivi de la machine rotative, cadence, aspiration sous vide et conformité d’aspect.',
      equipementParDefaut: 'Mouleuse Rotative Shuliy SL-4-4 & Pompe à vide (-0.06 MPa)'
    },
    FICHE_4_SECHAGE_QC: {
      titre: 'Séchage & Contrôle Qualité',
      titreCourt: '4. Séchage & QC',
      num: 'FICHE 4',
      stepIndex: 4,
      icone: Flame,
      description: 'Humidité résiduelle conforme (7-9%), décompte des rebuts et causes de dérive.',
      equipementParDefaut: 'Séchoir continu tunnel à gaz & Convoyeur à mailles'
    },
    FICHE_5_CONDITIONNEMENT: {
      titre: 'Conditionnement & Stockage (Lots 100u)',
      titreCourt: '5. Conditionnement',
      num: 'FICHE 5',
      stepIndex: 5,
      icone: Package,
      description: 'Ficelage en paquets de 100 unités, étiquetage conforme et palettisation quai.',
      equipementParDefaut: 'Table de cerclage mécanique & Presse de conditionnement'
    },
    FICHE_6_NETTOYAGE_CLOTURE: {
      titre: 'Nettoyage, Maintenance & Clôture',
      titreCourt: '6. Clôture & Arrêt',
      num: 'FICHE 6',
      stepIndex: 6,
      icone: ShieldCheck,
      description: 'Lavage cuves au jet haute pression, arrêt sécurisé et passation de quart.',
      equipementParDefaut: 'Ensemble de la chaîne de production & Réseau eau recyclée'
    }
  };

  const FICHE_KEYS: DailyFicheType[] = [
    'FICHE_1_RECEPTION_TRI',
    'FICHE_2_PULPAGE',
    'FICHE_3_MOULAGE',
    'FICHE_4_SECHAGE_QC',
    'FICHE_5_CONDITIONNEMENT',
    'FICHE_6_NETTOYAGE_CLOTURE'
  ];

  // Fiches filtrées par type sélectionné
  const currentFiches = useMemo(() => {
    return allFiches.filter(f => f.typeFiche === selectedFicheType);
  }, [allFiches, selectedFicheType]);

  // Fiches du jour par étape
  const fichesDuJourParEtape = useMemo(() => {
    const map: Record<DailyFicheType, DailyOperationalSheetRecord[]> = {
      FICHE_1_RECEPTION_TRI: [],
      FICHE_2_PULPAGE: [],
      FICHE_3_MOULAGE: [],
      FICHE_4_SECHAGE_QC: [],
      FICHE_5_CONDITIONNEMENT: [],
      FICHE_6_NETTOYAGE_CLOTURE: []
    };
    allFiches.forEach(f => {
      if (f.date === selectedDateFilter && map[f.typeFiche]) {
        map[f.typeFiche].push(f);
      }
    });
    return map;
  }, [allFiches, selectedDateFilter]);

  // Vérifier si une étape est déverrouillée séquentiellement pour la date sélectionnée
  const isEtapeUnlocked = (ficheType: DailyFicheType): boolean => {
    const index = FICHE_KEYS.indexOf(ficheType);
    if (index === 0) return true; // Étape 1 toujours ouverte

    // L'étape précédente doit avoir au moins 1 fiche enregistrée aujourd'hui
    const previousType = FICHE_KEYS[index - 1];
    const prevFiches = fichesDuJourParEtape[previousType];
    return prevFiches.length > 0;
  };

  // Incidents du jour
  const incidentsAujourdhui = useMemo(() => {
    return allIncidents.filter(inc => inc.date === selectedDateFilter);
  }, [allIncidents, selectedDateFilter]);

  // Modal de nouvelle fiche
  const [showModalNewFiche, setShowModalNewFiche] = useState(false);

  // État du formulaire universel
  const [formDate, setFormDate] = useState(todayStr);
  const [formHeure, setFormHeure] = useState(currentTimeStr);
  const [formShift, setFormShift] = useState<ShiftType>('SHIFT_UNIQUE_JOURNEE');
  const [formAgent, setFormAgent] = useState('Cheikh Ndiaye');
  const [formChefEquipe, setFormChefEquipe] = useState('Amadou Bâ');
  const [formSignature, setFormSignature] = useState('Amadou BÂ - Visa Responsable de Production');
  const [formObservations, setFormObservations] = useState('');

  // ── ÉTAT DE SIGNALEMENT D'INCIDENT / PANNE MACHINE À CETTE ÉTAPE ──
  const [panneSurvenue, setPanneSurvenue] = useState(false);
  const [panneHeure, setPanneHeure] = useState(currentTimeStr);
  const [panneEquipement, setPanneEquipement] = useState('');
  const [panneNature, setPanneNature] = useState<IncidentNatureType>('PANNE_MECANIQUE');
  const [panneDureeMinutes, setPanneDureeMinutes] = useState(30);
  const [panneCause, setPanneCause] = useState('');
  const [panneMesures, setPanneMesures] = useState('');
  const [panneImpactAlveoles, setPanneImpactAlveoles] = useState(500);

  // Données spécifiques Fiche 1 (Expression de Besoins & Approvisionnement Ligne)
  const [f1Origine, setF1Origine] = useState('Magasin Matières Premières Usine (Stock Trié Ngekhoh)');
  const [f1QuantiteKg, setF1QuantiteKg] = useState(2000);
  const [f1Etat, setF1Etat] = useState<'SEC' | 'HUMIDE' | 'SOUILLE'>('SEC');
  const [f1TriEffectue, setF1TriEffectue] = useState(true);
  const [f1QuantiteConformeKg, setF1QuantiteConformeKg] = useState(2000);
  const [f1QuantiteRejeteeKg, setF1QuantiteRejeteeKg] = useState(0);
  const [f1NonConformites, setF1NonConformites] = useState('Amidon cationique : 16 kg | AKD hydrofuge : 25 kg | Eau procédé recyclée : 18 m³');
  const [f1ActionCorrective, setF1ActionCorrective] = useState('Sortie magasin validée par Bon N° BSP-2026-001 — Balles admises au pulpeur');

  // Données spécifiques Fiche 2
  const [f2Cuve, setF2Cuve] = useState('Cuve Pulpeur N°1 (5 m³)');
  const [f2QuantitePapierKg, setF2QuantitePapierKg] = useState(400);
  const [f2VolumeEauM3, setF2VolumeEauM3] = useState(4.5);
  const [f2EauRecupereeM3, setF2EauRecupereeM3] = useState(3.4);
  const [f2Additifs, setF2Additifs] = useState('Amidon cationique : 1.6 kg (4 kg/T) | AKD hydrofuge : 6.0 kg (1.5%)');
  const [f2DureeMinutes, setF2DureeMinutes] = useState(25);
  const [f2Aspect, setF2Aspect] = useState<'HOMOGENE' | 'GRUMEAUX'>('HOMOGENE');
  const [f2Correction, setF2Correction] = useState('Ajustement rotation rotor et réinjection eau claire');

  // Données spécifiques Fiche 3
  const [f3Machine, setF3Machine] = useState('Mouleuse Rotative Shuliy SL-4-4 N°1');
  const [f3Debut, setF3Debut] = useState('08:30');
  const [f3Fin, setF3Fin] = useState('16:30');
  const [f3NombreAlveoles, setF3NombreAlveoles] = useState(13600);
  const [f3Defauts, setF3Defauts] = useState(false);
  const [f3TypeDefaut, setF3TypeDefaut] = useState('Aucun défaut notable');
  const [f3Reglage, setF3Reglage] = useState('Aspiration vide maintenue à -0.06 MPa');

  // Données spécifiques Fiche 4
  const [f4Sechoir, setF4Sechoir] = useState('Séchoir Continu Tunnel à Gaz N°1');
  const [f4DureeHeures, setF4DureeHeures] = useState(3.5);
  const [f4HumiditeConforme, setF4HumiditeConforme] = useState(true);
  const [f4AlveolesRebutees, setF4AlveolesRebutees] = useState(280);
  const [f4Cause, setF4Cause] = useState('Bordures légèrement froissées en sortie de moule');
  const [f4ActionCorrective, setF4ActionCorrective] = useState('Rebuts triés et renvoyés directement en pulpe');

  // Données spécifiques Fiche 5
  const [f5LotsConditionnes100u, setF5LotsConditionnes100u] = useState(133);
  const [f5TotalLots, setF5TotalLots] = useState(133);
  const [f5EtatVisuel, setF5EtatVisuel] = useState<'OK' | 'NOK'>('OK');
  const [f5ZoneStockage, setF5ZoneStockage] = useState('Zone A - Entrepôt Expéditions Quai 1');

  // Données spécifiques Fiche 6
  const [f6NettoyageCuves, setF6NettoyageCuves] = useState(true);
  const [f6NettoyageMachines, setF6NettoyageMachines] = useState(true);
  const [f6Anomalies, setF6Anomalies] = useState('RAS. Circuit mécanique dépoussiéré.');
  const [f6Intervention, setF6Intervention] = useState('Nettoyage au jet haute pression des tamis et pulpeur');
  const [f6PiecesConsommables, setF6PiecesConsommables] = useState('Eau industrielle boucle fermée, lubrifiant alimentaire');

  // Ouvrir modal en vérifiant l'ordre séquentiel
  const handleOpenModal = () => {
    const unlocked = isEtapeUnlocked(selectedFicheType);
    if (!unlocked) {
      const index = FICHE_KEYS.indexOf(selectedFicheType);
      const prevType = FICHE_KEYS[index - 1];
      const prevCfg = fichesConfig[prevType];
      alert(`⚠️ ORDRE DE PRODUCTION SÉQUENTIEL OBLIGATOIRE :\n\nVous ne pouvez pas ouvrir la ${fichesConfig[selectedFicheType].num} (${fichesConfig[selectedFicheType].titreCourt}) tant que l'étape précédente (${prevCfg.num} : ${prevCfg.titreCourt}) n'a pas été renseignée et validée pour la date du ${selectedDateFilter} !`);
      return;
    }

    // Préremplir équipement par défaut
    setPanneEquipement(fichesConfig[selectedFicheType].equipementParDefaut);
    setPanneSurvenue(false);
    setPanneHeure(currentTimeStr);
    setPanneCause('');
    setPanneMesures('');
    setShowModalNewFiche(true);
  };

  const handleCreateFiche = async (e: React.FormEvent) => {
    e.preventDefault();

    // Vérification de sécurité supplémentaire de l'ordre séquentiel
    const index = FICHE_KEYS.indexOf(selectedFicheType);
    if (index > 0) {
      const prevType = FICHE_KEYS[index - 1];
      const prevFiches = allFiches.filter(f => f.typeFiche === prevType && f.date === formDate);
      if (prevFiches.length === 0) {
        alert(`⚠️ ORDRE SÉQUENTIEL NON RESPECTÉ : La fiche précédente (${fichesConfig[prevType].num}) doit être complétée pour le ${formDate} avant de valider cette étape.`);
        return;
      }
    }

    let donnees: Record<string, any> = {};

    if (selectedFicheType === 'FICHE_1_RECEPTION_TRI') {
      donnees = {
        originePapier: f1Origine,
        quantiteRecueKg: Number(f1QuantiteKg),
        etatPapier: f1Etat,
        triEffectue: f1TriEffectue,
        quantiteConformeKg: Number(f1QuantiteConformeKg),
        quantiteRejeteeKg: Number(f1QuantiteRejeteeKg),
        nonConformitesDetectees: f1NonConformites,
        actionCorrective: f1ActionCorrective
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
        eauAppointPourProchaineProductionM3: appoint,
        tauxRecyclageEauPourcent: tauxRecyc,
        additifsUtilises: f2Additifs,
        dureePulpageMinutes: Number(f2DureeMinutes),
        aspectPate: f2Aspect,
        correctionAppliquee: f2Correction
      };
    } else if (selectedFicheType === 'FICHE_3_MOULAGE') {
      donnees = {
        machineMoulageNumero: f3Machine,
        debutProduction: f3Debut,
        finProduction: f3Fin,
        nombreAlveolesProduites: Number(f3NombreAlveoles),
        defautsObserves: f3Defauts,
        typeDefaut: f3TypeDefaut,
        reglageEffectue: f3Reglage
      };
    } else if (selectedFicheType === 'FICHE_4_SECHAGE_QC') {
      donnees = {
        sechoirUtilise: f4Sechoir,
        dureeSechageHeures: Number(f4DureeHeures),
        humiditeResiduelleConforme: f4HumiditeConforme,
        alveolesRebuteesQuantite: Number(f4AlveolesRebutees),
        causePrincipale: f4Cause,
        actionCorrectiveAppliquee: f4ActionCorrective
      };
    } else if (selectedFicheType === 'FICHE_5_CONDITIONNEMENT') {
      donnees = {
        lotsConditionnes100u: Number(f5LotsConditionnes100u),
        totalAlveolesEmballees: Number(f5LotsConditionnes100u) * 100,
        conformiteVisuelle: f5EtatVisuel,
        zoneStockage: f5ZoneStockage
      };
    } else if (selectedFicheType === 'FICHE_6_NETTOYAGE_CLOTURE') {
      donnees = {
        nettoyageCuvesEffectue: f6NettoyageCuves,
        nettoyageMachinesEffectue: f6NettoyageMachines,
        anomaliesTechniquesObservees: f6Anomalies,
        interventionRealisee: f6Intervention,
        piecesConsommablesUtilisees: f6PiecesConsommables
      };
    }

    // Données d'incident si panne déclarée
    if (panneSurvenue) {
      donnees.incidentPanne = {
        survenue: true,
        heure: panneHeure,
        equipement: panneEquipement || fichesConfig[selectedFicheType].equipementParDefaut,
        nature: panneNature,
        dureeMinutes: Number(panneDureeMinutes),
        cause: panneCause || 'Arrêt d’urgence / Panne mécanique sur la ligne',
        mesures: panneMesures || 'Intervention de l’opérateur et responsable de production',
        impactAlveoles: Number(panneImpactAlveoles)
      };
    }

    const ficheId = `fiche-${selectedFicheType.toLowerCase()}-${formDate}-${Date.now()}`;
    const auditId = `audit-fiche-${Date.now()}`;
    const numeroFiche = `FICH-${selectedFicheType.split('_')[1]}-${formDate.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

    const newFiche: DailyOperationalSheetRecord = {
      id: ficheId,
      numeroFiche,
      typeFiche: selectedFicheType,
      date: formDate,
      heure: formHeure,
      shift: formShift,
      agentResponsable: formAgent,
      chefEquipe: formChefEquipe,
      statutValidation: 'VALIDE',
      heureValidation: currentTimeStr,
      signatureChefEquipe: formSignature,
      observations: formObservations,
      donnees,
      auditLogId: auditId
    };

    try {
      await db.dailyOperationalSheets.add(newFiche);

      // Si panne survenue à cette étape, on enregistre l'incident dans db.machineIncidents
      if (panneSurvenue) {
        const incidentId = `inc-${formDate}-${Date.now()}`;
        const newIncident: MachineIncidentRecord = {
          id: incidentId,
          numeroIncident: `INC-${formDate.replace(/-/g, '')}-${Math.floor(10 + Math.random() * 90)}`,
          date: formDate,
          heureDebut: panneHeure,
          heureFin: currentTimeStr,
          dureeArretMinutes: Number(panneDureeMinutes),
          dureeArretHeures: Number(panneDureeMinutes) / 60,
          equipementConcerne: panneEquipement || fichesConfig[selectedFicheType].equipementParDefaut,
          natureIncident: panneNature,
          causeIdentifiee: panneCause || `Panne survenue lors de l'étape ${fichesConfig[selectedFicheType].num}`,
          mesuresPrises: panneMesures || 'Intervention d\'urgence et sécurisation de la ligne',
          recoursAssistanceExterieure: false,
          impactProductionAlveoles: Number(panneImpactAlveoles),
          responsableResolution: formChefEquipe,
          statutCloture: 'EN_COURS',
          rapportProductionId: ficheId
        };
        await db.machineIncidents.add(newIncident);

        // Notification d'alerte spécifique panne
        await db.notifications.add({
          id: `notif-panne-${Date.now()}`,
          type: 'production',
          title: `🚨 Arrêt Machine Déclaré : ${fichesConfig[selectedFicheType].num} à ${panneHeure}`,
          message: `Une panne a été signalée sur ${newIncident.equipementConcerne} à ${panneHeure} (${panneDureeMinutes} min d'arrêt). Cause: ${newIncident.causeIdentifiee}.`,
          date: new Date().toISOString(),
          isRead: false
        });
      }

      // Audit Log officiel
      await db.auditLogs.add({
        id: auditId,
        timestamp: new Date().toISOString(),
        userNom: formChefEquipe,
        userRole: 'RESPONSABLE_PRODUCTION',
        action: 'CREATION_FICHE_OPERATIONNELLE',
        entite: 'PRODUCTION_JOURNALIERE',
        description: `Validation séquentielle de la ${fichesConfig[selectedFicheType].num} (${fichesConfig[selectedFicheType].titreCourt}) - N° ${numeroFiche}. Agent: ${formAgent}, Visa Chef: ${formSignature}.${panneSurvenue ? ` 🚨 PANNE SIGNALÉE à ${panneHeure} sur ${panneEquipement} (${panneDureeMinutes} min)` : ''}`
      });

      setShowModalNewFiche(false);
      alert(`✅ ${fichesConfig[selectedFicheType].num} validée avec succès !${panneSurvenue ? '\n\n🚨 L\'arrêt machine a été enregistré dans le registre des pannes avec son heure exacte et son étape.' : ''}`);
    } catch (err: any) {
      alert("Erreur lors de l'enregistrement de la fiche : " + err?.message);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      
      {/* ── BANNIÈRE ET WORKFLOW ÉLÉGANT SANS SURCHARGE ── */}
      <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 rounded-3xl text-white shadow-xl border border-indigo-900/50">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-3 py-1 rounded-full text-[11px] font-black bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 uppercase tracking-wider">
                Traçabilité & Séquence Usine Alvéoles
              </span>
              <span className="text-xs text-slate-300 font-bold flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-400" /> Date active : {selectedDateFilter}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white mt-1.5 flex items-center gap-2">
              <span>Workflow des 6 Fiches Opérationnelles</span>
            </h2>
            <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
              Ordre strict du process de fabrication : chaque fiche journalière doit être remplie avant d'autoriser l'étape suivante. Tout arrêt ou panne de machine est tracé avec son étape et son heure exacte.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            {incidentsAujourdhui.length > 0 && (
              <button
                type="button"
                onClick={() => setShowIncidentsPanel(prev => !prev)}
                className="px-3.5 py-2.5 rounded-2xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-400/40 font-bold text-xs flex items-center gap-1.5 transition-all animate-pulse"
              >
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                <span>{incidentsAujourdhui.length} Panne{incidentsAujourdhui.length > 1 ? 's' : ''} signalée{incidentsAujourdhui.length > 1 ? 's' : ''}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenModal}
              className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 flex items-center gap-1.5 transition-all shrink-0 active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Remplir {fichesConfig[selectedFicheType].num}</span>
            </button>
          </div>
        </div>

        {/* ── STEPPER LINÉAIRE HORIZONTAL REDESSINÉ (AÉRÉ & CLAIR) ── */}
        <div className="mt-6 pt-5 border-t border-slate-800/80">
          <div className="flex items-center justify-between mb-3 text-xs">
            <span className="font-black uppercase tracking-wider text-slate-400 text-[11px] flex items-center gap-1.5">
              <span>Séquence de Fabrication A à Z</span>
            </span>
            <span className="text-slate-400 text-[11px]">
              Sélectionnez une étape pour afficher son historique et saisir sa fiche
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            {FICHE_KEYS.map((key, idx) => {
              const cfg = fichesConfig[key];
              const Icone = cfg.icone;
              const isSelected = selectedFicheType === key;
              const unlocked = isEtapeUnlocked(key);
              const fichesCount = fichesDuJourParEtape[key].length;
              const isCompletedToday = fichesCount > 0;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedFicheType(key)}
                  className={`relative p-3.5 rounded-2xl text-left transition-all border flex flex-col justify-between ${
                    isSelected
                      ? 'bg-indigo-600 text-white border-indigo-400 shadow-xl shadow-indigo-950/50 ring-2 ring-indigo-400/50'
                      : isCompletedToday
                      ? 'bg-slate-800/90 hover:bg-slate-800 text-slate-200 border-emerald-500/50'
                      : unlocked
                      ? 'bg-slate-800/40 hover:bg-slate-800/70 text-slate-300 border-slate-700'
                      : 'bg-slate-900/40 border-slate-800 text-slate-500 opacity-60 hover:opacity-80'
                  }`}
                >
                  {/* Top Bar : Numéro d'étape + Statut */}
                  <div className="flex items-center justify-between w-full">
                    <span className={`w-6 h-6 rounded-lg text-[11px] font-black flex items-center justify-center font-mono ${
                      isSelected
                        ? 'bg-white text-indigo-950'
                        : isCompletedToday
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-700 text-slate-300'
                    }`}>
                      {idx + 1}
                    </span>

                    <span className="text-[10px] font-bold">
                      {isCompletedToday ? (
                        <span className="text-emerald-400 flex items-center gap-0.5">
                          <CheckCheck className="w-3 h-3" /> Fait ({fichesCount})
                        </span>
                      ) : unlocked ? (
                        <span className={isSelected ? 'text-amber-300' : 'text-slate-400'}>
                          En attente
                        </span>
                      ) : (
                        <span className="text-slate-500 flex items-center gap-0.5">
                          <Lock className="w-3 h-3" /> Bloqué
                        </span>
                      )}
                    </span>
                  </div>

                  {/* Corps : Titre et Icône */}
                  <div className="mt-3">
                    <div className="flex items-center gap-1.5">
                      <Icone className={`w-4 h-4 shrink-0 ${isSelected ? 'text-amber-300' : isCompletedToday ? 'text-emerald-400' : 'text-slate-400'}`} />
                      <strong className="text-xs font-black truncate block">{cfg.titreCourt}</strong>
                    </div>
                    <span className={`text-[10px] block truncate mt-1 ${isSelected ? 'text-indigo-200' : 'text-slate-400'}`}>
                      {cfg.num}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── PANNEAU D'ALERTE : PANNES ET ARRÊTS SIGNALÉS DU JOUR ── */}
      {incidentsAujourdhui.length > 0 && showIncidentsPanel && (
        <div className="bg-rose-50 border border-rose-200 p-5 rounded-3xl animate-fadeIn">
          <div className="flex items-center justify-between pb-3 border-b border-rose-200">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-rose-600" />
              <h3 className="text-sm font-black text-rose-950">
                Registre des Pannes & Arrêts Signalés le {selectedDateFilter}
              </h3>
            </div>
            <span className="text-xs font-bold text-rose-700 bg-rose-100 px-2.5 py-0.5 rounded-full">
              {incidentsAujourdhui.length} Arrêt{incidentsAujourdhui.length > 1 ? 's' : ''} enregistré{incidentsAujourdhui.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            {incidentsAujourdhui.map(inc => (
              <div key={inc.id} className="bg-white p-3.5 rounded-2xl border border-rose-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm text-xs">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-mono font-bold text-[10px]">
                      {inc.heureDebut}
                    </span>
                    <strong className="text-slate-900 font-black">{inc.equipementConcerne}</strong>
                    <span className="text-slate-500 font-medium">({inc.natureIncident})</span>
                    <span className="text-rose-700 font-bold bg-rose-50 px-2 py-0.5 rounded">
                      Durée : {inc.dureeArretMinutes} min
                    </span>
                  </div>
                  <p className="text-slate-600 text-[11px] mt-1">
                    <strong>Cause :</strong> {inc.causeIdentifiee} • <strong>Mesures :</strong> {inc.mesuresPrises}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="text-[10px] text-slate-400 block">Signalé par</span>
                  <span className="text-xs font-bold text-slate-800">{inc.responsableResolution}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── BANDEAU ÉTAPE SÉLECTIONNÉE & HISTORIQUE DES FICHES ── */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-lg text-xs font-black bg-indigo-100 text-indigo-900 font-mono">
                {fichesConfig[selectedFicheType].num}
              </span>
              <h3 className="text-base font-black text-slate-900">
                {fichesConfig[selectedFicheType].titre}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {fichesConfig[selectedFicheType].description}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-all shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimer le Registre</span>
            </button>
          </div>
        </div>

        {/* Historique des fiches pour l'étape */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {currentFiches.map(fiche => {
            const aPanne = Boolean(fiche.donnees?.incidentPanne?.survenue);
            const panneInfo = fiche.donnees?.incidentPanne;

            return (
              <div
                key={fiche.id}
                className={`p-4 rounded-2xl border transition-all flex flex-col justify-between ${
                  aPanne 
                    ? 'bg-rose-50/40 border-rose-300 shadow-sm' 
                    : 'bg-slate-50/80 hover:bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/80">
                    <span className="font-mono text-xs font-black text-indigo-900">
                      {fiche.numeroFiche}
                    </span>
                    <div className="flex items-center gap-1">
                      {aPanne && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white flex items-center gap-0.5 animate-pulse">
                          <AlertTriangle className="w-3 h-3" /> Arrêt Machine
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                        VALIDÉE
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Date & Heure :</span>
                      <strong className="text-slate-800">{fiche.date} à {fiche.heure}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Agent Terrain :</span>
                      <strong className="text-slate-800">{fiche.agentResponsable}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Chef d'Équipe :</span>
                      <strong className="text-indigo-900">{fiche.chefEquipe}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Signature :</span>
                      <span className="font-mono text-[11px] text-slate-700 font-bold">{fiche.signatureChefEquipe || 'A. Bâ'}</span>
                    </div>

                    {/* Données spécifiques selon l'étape */}
                    <div className="mt-3 p-2.5 bg-white rounded-xl border border-slate-200 text-[11px] space-y-1">
                      {fiche.typeFiche === 'FICHE_1_RECEPTION_TRI' && (
                        <>
                          <div><strong>Source :</strong> {fiche.donnees.originePapier || 'Magasin Stock Usine'}</div>
                          <div><strong>Besoin exprimé :</strong> {fiche.donnees.quantiteRecueKg} kg ({fiche.donnees.etatPapier})</div>
                          <div className="text-emerald-700"><strong>Admis au pulpeur :</strong> {fiche.donnees.quantiteConformeKg} kg {fiche.donnees.quantiteRejeteeKg ? `(Écart: ${fiche.donnees.quantiteRejeteeKg} kg)` : ''}</div>
                          {fiche.donnees.nonConformitesDetectees && (
                            <div className="text-xs text-slate-500"><strong>Additifs requis :</strong> {fiche.donnees.nonConformitesDetectees}</div>
                          )}
                        </>
                      )}
                      {fiche.typeFiche === 'FICHE_2_PULPAGE' && (
                        <>
                          <div><strong>Cuve :</strong> {fiche.donnees.cuveUtilisee}</div>
                          <div><strong>Papier :</strong> {fiche.donnees.quantitePapierIntroduiteKg} kg | <strong>Eau injectée :</strong> {fiche.donnees.volumeEauM3} m³</div>
                          {fiche.donnees.eauRecupereeM3 !== undefined && (
                            <div className="text-emerald-700 font-bold">
                              💧 <strong>Eau recyclée :</strong> {fiche.donnees.eauRecupereeM3} m³ ({fiche.donnees.tauxRecyclageEauPourcent || Math.round((fiche.donnees.eauRecupereeM3 / (fiche.donnees.volumeEauM3 || 1)) * 100)}%) • Appoint suivant : +{fiche.donnees.eauAppointPourProchaineProductionM3 || Math.max(0, (fiche.donnees.volumeEauM3 || 0) - fiche.donnees.eauRecupereeM3).toFixed(1)} m³
                            </div>
                          )}
                          <div><strong>Additifs :</strong> {fiche.donnees.additifsUtilises}</div>
                          <div className="text-indigo-700"><strong>Durée :</strong> {fiche.donnees.dureePulpageMinutes} min ({fiche.donnees.aspectPate})</div>
                        </>
                      )}
                      {fiche.typeFiche === 'FICHE_3_MOULAGE' && (
                        <>
                          <div><strong>Machine :</strong> {fiche.donnees.machineMoulageNumero}</div>
                          <div><strong>Horaires :</strong> {fiche.donnees.debutProduction} → {fiche.donnees.finProduction}</div>
                          <div className="text-emerald-700 font-black"><strong>Alvéoles produites :</strong> {Number(fiche.donnees.nombreAlveolesProduites).toLocaleString()} unités</div>
                        </>
                      )}
                      {fiche.typeFiche === 'FICHE_4_SECHAGE_QC' && (
                        <>
                          <div><strong>Séchoir :</strong> {fiche.donnees.sechoirUtilise} ({fiche.donnees.dureeSechageHeures} h)</div>
                          <div><strong>Humidité conforme :</strong> {fiche.donnees.humiditeResiduelleConforme ? 'OUI' : 'NON'}</div>
                          <div className="text-amber-800"><strong>Rebuts :</strong> {fiche.donnees.alveolesRebuteesQuantite} alvéoles ({fiche.donnees.causePrincipale})</div>
                        </>
                      )}
                      {fiche.typeFiche === 'FICHE_5_CONDITIONNEMENT' && (
                        <>
                          <div><strong>Lots de 100u :</strong> {fiche.donnees.lotsConditionnes100u} paquets</div>
                          <div><strong>Total conditionné :</strong> {fiche.donnees.totalAlveolesEmballees || fiche.donnees.lotsConditionnes100u * 100} unités</div>
                          <div><strong>Zone stockage :</strong> {fiche.donnees.zoneStockage}</div>
                        </>
                      )}
                      {fiche.typeFiche === 'FICHE_6_NETTOYAGE_CLOTURE' && (
                        <>
                          <div><strong>Nettoyage Cuves :</strong> {fiche.donnees.nettoyageCuvesEffectue ? 'OUI (OK)' : 'NON'}</div>
                          <div><strong>Nettoyage Machines :</strong> {fiche.donnees.nettoyageMachinesEffectue ? 'OUI (OK)' : 'NON'}</div>
                          <div><strong>Anomalies :</strong> {fiche.donnees.anomaliesTechniquesObservees}</div>
                        </>
                      )}

                      {/* Encart spécifique si incident panne déclaré à cette étape */}
                      {aPanne && panneInfo && (
                        <div className="mt-2 p-2 rounded-lg bg-rose-100/70 border border-rose-300 text-rose-950 text-[10px]">
                          <strong className="block text-rose-800 font-black">🚨 Panne signalée à {panneInfo.heure} :</strong>
                          <div>Organe : {panneInfo.equipement} ({panneInfo.dureeMinutes} min d'arrêt)</div>
                          <div>Cause : {panneInfo.cause}</div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-200/80 flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{fiche.shift === 'SHIFT_UNIQUE_JOURNEE' ? 'Shift Unique (08h-17h)' : (fiche.shift || 'Shift Unique')}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => exportFicheOperationnellePdf(fiche)}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[10px] inline-flex items-center gap-1 border border-indigo-200 transition-colors shadow-2xs cursor-pointer"
                      title="Imprimer cette Fiche Opérationnelle en A4 (PDF)"
                    >
                      <Printer className="w-3 h-3 text-indigo-600" />
                      <span>Fiche A4</span>
                    </button>
                    <span className="text-emerald-700 font-black flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Signé
                    </span>
                  </div>
                </div>
              </div>
            );
          })}

          {currentFiches.length === 0 && (
            <div className="col-span-full py-12 text-center text-slate-400">
              <FileText className="w-10 h-10 mx-auto text-slate-300 mb-2" />
              <p className="font-bold text-sm text-slate-600">Aucune fiche enregistrée pour {fichesConfig[selectedFicheType].num}</p>
              <p className="text-xs mt-1">Cliquez sur le bouton « Remplir {fichesConfig[selectedFicheType].num} » pour démarrer la saisie.</p>
            </div>
          )}
        </div>
      </div>

      {/* ── MODAL DE SAISIE D'UNE NOUVELLE FICHE OPÉRATIONNELLE AVEC GESTION DE PANNE ── */}
      {showModalNewFiche && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto flex flex-col">
            
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <span className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600 font-black">
                  <FileText className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Saisie {fichesConfig[selectedFicheType].num} – {fichesConfig[selectedFicheType].titre}
                  </h3>
                  <p className="text-xs text-slate-500">Unité de production d’alvéoles en papier recyclé</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModalNewFiche(false)}
                className="text-slate-400 hover:text-slate-600 p-2 text-base font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateFiche} className="mt-4 space-y-4">
              
              {/* Informations Générales */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Date *</label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Heure de Saisie *</label>
                  <input
                    type="time"
                    value={formHeure}
                    onChange={e => setFormHeure(e.target.value)}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Shift de Travail (Unique) *</label>
                  <select
                    value={formShift}
                    onChange={e => setFormShift(e.target.value as ShiftType)}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-amber-50/50"
                  >
                    <option value="SHIFT_UNIQUE_JOURNEE">Shift Unique Journalier (08h00 – 17h00 • Pause 1h)</option>
                  </select>
                </div>
              </div>

              {/* CHAMPS SPÉCIFIQUES SELON L'ÉTAPE */}
              {selectedFicheType === 'FICHE_1_RECEPTION_TRI' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Source Matière / Magasin Stock *</label>
                    <input
                      type="text"
                      value={f1Origine}
                      onChange={e => setF1Origine(e.target.value)}
                      placeholder="Ex: Magasin Matières Premières Usine (Stock Trié Ngekhoh)"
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
                      placeholder="Ex: Amidon cationique (16 kg) | AKD hydrofuge (25 kg) | Eau recyclée (18 m³)"
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Visa magasin & Bon de Sortie associé</label>
                    <input
                      type="text"
                      value={f1ActionCorrective}
                      onChange={e => setF1ActionCorrective(e.target.value)}
                      placeholder="Ex: Sortie Magasin validée par Bon N° BSP-2026-001 — Balles admises au pulpeur"
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {selectedFicheType === 'FICHE_2_PULPAGE' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Cuve utilisée *</label>
                      <input
                        type="text"
                        value={f2Cuve}
                        onChange={e => setF2Cuve(e.target.value)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Quantité papier introduite (kg) *</label>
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
                      <label className="block text-xs font-bold text-slate-700 mb-1">Volume d'eau injecté (m³) *</label>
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
                      <label className="block text-xs font-bold text-slate-700 mb-1">Eau récupérée / recyclée (m³) *</label>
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
                      <label className="block text-xs font-bold text-slate-700 mb-1">Durée de pulpage (min) *</label>
                      <input
                        type="number"
                        value={f2DureeMinutes}
                        onChange={e => setF2DureeMinutes(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  </div>

                  {/* Bilan du circuit fermé d'eau en direct */}
                  <div className="p-3 rounded-xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Taux de recyclage eau</span>
                      <strong className="text-emerald-400 font-black text-sm">
                        {f2VolumeEauM3 > 0 ? Math.round((f2EauRecupereeM3 / f2VolumeEauM3) * 100) : 0}% d'eau réutilisée
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Eau nette évaporée</span>
                      <strong className="text-amber-400 font-black text-sm">
                        {Math.max(0, f2VolumeEauM3 - f2EauRecupereeM3).toFixed(1)} m³
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-semibold">Appoint à ajouter pour production suivante</span>
                      <strong className="text-sky-400 font-black text-sm">
                        +{Math.max(0, f2VolumeEauM3 - f2EauRecupereeM3).toFixed(1)} m³
                      </strong>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Additifs utilisés (type / dose) *</label>
                    <input
                      type="text"
                      value={f2Additifs}
                      onChange={e => setF2Additifs(e.target.value)}
                      placeholder="Ex: Amidon cationique 1.6 kg, AKD 6.0 kg"
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Aspect de la pâte *</label>
                      <select
                        value={f2Aspect}
                        onChange={e => setF2Aspect(e.target.value as any)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="HOMOGENE">Homogène (Parfait)</option>
                        <option value="GRUMEAUX">Présence de Grumeaux</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Correction si nécessaire</label>
                      <input
                        type="text"
                        value={f2Correction}
                        onChange={e => setF2Correction(e.target.value)}
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>
                </div>
              )}

              {selectedFicheType === 'FICHE_3_MOULAGE' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Machine de moulage n° *</label>
                    <input
                      type="text"
                      value={f3Machine}
                      onChange={e => setF3Machine(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Début production *</label>
                      <input
                        type="time"
                        value={f3Debut}
                        onChange={e => setF3Debut(e.target.value)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Fin production *</label>
                      <input
                        type="time"
                        value={f3Fin}
                        onChange={e => setF3Fin(e.target.value)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Nombre d'alvéoles produites *</label>
                      <input
                        type="number"
                        value={f3NombreAlveoles}
                        onChange={e => setF3NombreAlveoles(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-emerald-300 bg-emerald-50/50"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Défauts observés ?</label>
                      <select
                        value={f3Defauts ? 'OUI' : 'NON'}
                        onChange={e => setF3Defauts(e.target.value === 'OUI')}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="NON">NON (Conforme)</option>
                        <option value="OUI">OUI (Défauts)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Type de défaut</label>
                      <input
                        type="text"
                        value={f3TypeDefaut}
                        onChange={e => setF3TypeDefaut(e.target.value)}
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Réglage / Correction effectuée</label>
                    <input
                      type="text"
                      value={f3Reglage}
                      onChange={e => setF3Reglage(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {selectedFicheType === 'FICHE_4_SECHAGE_QC' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Séchoir utilisé *</label>
                      <input
                        type="text"
                        value={f4Sechoir}
                        onChange={e => setF4Sechoir(e.target.value)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Durée de séchage (h) *</label>
                      <input
                        type="number"
                        step="0.1"
                        value={f4DureeHeures}
                        onChange={e => setF4DureeHeures(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Humidité résiduelle conforme ? *</label>
                      <select
                        value={f4HumiditeConforme ? 'OUI' : 'NON'}
                        onChange={e => setF4HumiditeConforme(e.target.value === 'OUI')}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="OUI">OUI (7 - 9 % sec)</option>
                        <option value="NON">NON (Humide / Rebut)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Alvéoles rebutées (quantité)</label>
                      <input
                        type="number"
                        value={f4AlveolesRebutees}
                        onChange={e => setF4AlveolesRebutees(Number(e.target.value))}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-rose-300 bg-rose-50/50"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Cause principale du rebut</label>
                    <input
                      type="text"
                      value={f4Cause}
                      onChange={e => setF4Cause(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Action corrective</label>
                    <input
                      type="text"
                      value={f4ActionCorrective}
                      onChange={e => setF4ActionCorrective(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {selectedFicheType === 'FICHE_5_CONDITIONNEMENT' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Lots conditionnés (100 u) *</label>
                      <input
                        type="number"
                        value={f5LotsConditionnes100u}
                        onChange={e => {
                          setF5LotsConditionnes100u(Number(e.target.value));
                          setF5TotalLots(Number(e.target.value));
                        }}
                        className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">État visuel des lots *</label>
                      <select
                        value={f5EtatVisuel}
                        onChange={e => setF5EtatVisuel(e.target.value as any)}
                        className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="OK">OK (Fardeaux bien ficelés et étiquetés)</option>
                        <option value="NOK">NOK (Reconditionnement requis)</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Zone de stockage *</label>
                    <input
                      type="text"
                      value={f5ZoneStockage}
                      onChange={e => setF5ZoneStockage(e.target.value)}
                      className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300"
                      required
                    />
                  </div>
                </div>
              )}

              {selectedFicheType === 'FICHE_6_NETTOYAGE_CLOTURE' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={f6NettoyageCuves}
                        onChange={e => setF6NettoyageCuves(e.target.checked)}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <span className="text-xs font-bold text-slate-800">Nettoyage des cuves effectué</span>
                    </label>
                    <label className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={f6NettoyageMachines}
                        onChange={e => setF6NettoyageMachines(e.target.checked)}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <span className="text-xs font-bold text-slate-800">Nettoyage machines effectué</span>
                    </label>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Anomalies techniques observées</label>
                    <input
                      type="text"
                      value={f6Anomalies}
                      onChange={e => setF6Anomalies(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Intervention réalisée</label>
                    <input
                      type="text"
                      value={f6Intervention}
                      onChange={e => setF6Intervention(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Pièces / consommables utilisés</label>
                    <input
                      type="text"
                      value={f6PiecesConsommables}
                      onChange={e => setF6PiecesConsommables(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {/* ── SECTION CRITIQUE : SIGNALEMENT D'INCIDENT / PANNE MACHINE À CETTE ÉTAPE ── */}
              <div className="p-4 rounded-2xl border transition-all bg-slate-50 border-slate-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wrench className={`w-4 h-4 ${panneSurvenue ? 'text-rose-600' : 'text-slate-500'}`} />
                    <span className="text-xs font-black text-slate-900">
                      Arrêt Machine / Panne survenue à cette étape ?
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPanneSurvenue(false)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                        !panneSurvenue 
                          ? 'bg-emerald-600 text-white' 
                          : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                      }`}
                    >
                      Non (Normal)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPanneSurvenue(true)}
                      className={`px-3 py-1 rounded-lg text-xs font-black transition-all ${
                        panneSurvenue 
                          ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30' 
                          : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                      }`}
                    >
                      Oui (Arrêt / Panne)
                    </button>
                  </div>
                </div>

                {panneSurvenue && (
                  <div className="mt-4 pt-3 border-t border-rose-200 space-y-3 animate-fadeIn bg-rose-50/50 p-3.5 rounded-xl border">
                    <div className="flex items-center gap-2 text-rose-800 text-xs font-black">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>Enregistrement précis de la panne (Heure & Organe affecté)</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Heure exacte de la panne *
                        </label>
                        <input
                          type="time"
                          value={panneHeure}
                          onChange={e => setPanneHeure(e.target.value)}
                          className="w-full text-xs font-black p-2.5 rounded-xl border border-rose-300 bg-white"
                          required={panneSurvenue}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Organe / Machine affectée *
                        </label>
                        <input
                          type="text"
                          value={panneEquipement}
                          onChange={e => setPanneEquipement(e.target.value)}
                          placeholder="Ex: Pulpeur, Mouleuse Shuliy..."
                          className="w-full text-xs font-bold p-2.5 rounded-xl border border-rose-300 bg-white"
                          required={panneSurvenue}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Nature de l'incident *
                        </label>
                        <select
                          value={panneNature}
                          onChange={e => setPanneNature(e.target.value as IncidentNatureType)}
                          className="w-full text-xs font-bold p-2.5 rounded-xl border border-rose-300 bg-white"
                        >
                          <option value="PANNE_MECANIQUE">Panne Mécanique</option>
                          <option value="COUPURE_ELECTRIQUE">Coupure Électrique</option>
                          <option value="BLOCAGE_MACHINE">Blocage Machine</option>
                          <option value="PANNE_HYDRAULIQUE_VIDE">Panne Hydraulique / Vide</option>
                          <option value="DERIVE_QUALITE">Dérive Qualité</option>
                          <option value="AUTRE">Autre Incident</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Durée d'arrêt estimée (minutes) *
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={panneDureeMinutes}
                          onChange={e => setPanneDureeMinutes(Number(e.target.value))}
                          className="w-full text-xs font-black p-2.5 rounded-xl border border-rose-300 bg-white"
                          required={panneSurvenue}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Perte estimée d'alvéoles
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={panneImpactAlveoles}
                          onChange={e => setPanneImpactAlveoles(Number(e.target.value))}
                          className="w-full text-xs font-black p-2.5 rounded-xl border border-rose-300 bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Cause identifiée & Mesures immédiates prises *
                      </label>
                      <input
                        type="text"
                        value={panneCause}
                        onChange={e => setPanneCause(e.target.value)}
                        placeholder="Ex: Bourrage pâte au niveau du tamis, débouchage et rinçage haute pression"
                        className="w-full text-xs font-medium p-2.5 rounded-xl border border-rose-300 bg-white"
                        required={panneSurvenue}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Responsables & Signatures */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-indigo-50/70 rounded-2xl border border-indigo-200">
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">Agent Responsable *</label>
                  <input
                    type="text"
                    value={formAgent}
                    onChange={e => setFormAgent(e.target.value)}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-indigo-300 bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">Validation Chef d'Équipe *</label>
                  <input
                    type="text"
                    value={formChefEquipe}
                    onChange={e => setFormChefEquipe(e.target.value)}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-indigo-300 bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">Signature / Visa *</label>
                  <input
                    type="text"
                    value={formSignature}
                    onChange={e => setFormSignature(e.target.value)}
                    className="w-full text-xs font-bold p-2.5 rounded-xl border border-indigo-300 bg-white"
                    required
                  />
                </div>
              </div>

              {/* Observations */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Observations générales de l'étape</label>
                <input
                  type="text"
                  value={formObservations}
                  onChange={e => setFormObservations(e.target.value)}
                  placeholder="Remarques complémentaires du chef d'équipe..."
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                />
              </div>

              {/* Boutons d'action */}
              <div className="sticky bottom-0 bg-white pt-3 border-t border-slate-100 flex items-center justify-end gap-2 mt-auto">
                <button
                  type="button"
                  onClick={() => setShowModalNewFiche(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs shadow-md flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Valider & Signer {fichesConfig[selectedFicheType].num}</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
};
