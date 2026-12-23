import React, { useState, useMemo, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { StartupChecklistRecord, ShiftType, OperationalCheckPoint } from '../../types';
import { 
  ShieldCheck, Power, AlertTriangle, CheckCircle2, Clock, 
  UserCheck, FileText, Check, AlertOctagon, History, Printer, Sparkles, ChevronRight,
  Lock, Unlock, Download, Wrench, BellRing, Droplets, Zap, Flame, Cog, HelpCircle,
  ArrowRight, ShieldAlert, CheckCheck, RefreshCw
} from 'lucide-react';
import { exportStartupChecklistPdf } from '../../services/pdfExport';

interface ProcedureDemarrageSectionProps {
  onWorkflowUnlocked?: () => void;
}

// ── Causes prédéfinies par point de contrôle selon les directives client ──
const CAUSES_DEFAUT = {
  ELECTRICITE: [
    "Coupure d'électricité réseau",
    "Baisse de tension anormale (< 360V)",
    "Coupe-circuit / Disjoncteur déclenché",
    "Panne inconnue",
    "Autre anomalie électrique"
  ],
  PULPEUR: [
    "Défaut d'alimentation électrique",
    "Courroie usée ou détendue",
    "Tambour dysfonctionnel / bloqué",
    "Mauvais raccordement et défaut d'étanchéité",
    "Présence de débris ou corps étrangers",
    "Autre anomalie mécanique"
  ],
  HOMOGENEISATEUR: [
    "Défaut d'alimentation électrique",
    "Brasseur dysfonctionnel / grippé",
    "Mauvais raccordement",
    "Pompe défectueuse / perte d'aspiration",
    "Présence de saletés dans la cuve",
    "Autre anomalie brasseur"
  ],
  MOULAGE: [
    "Défaut d'alimentation électrique",
    "Présence de débris sur les moules",
    "Défaut du mécanisme de rotation Shuliy",
    "Perte d'aspiration de vide",
    "Défaut d'alignement des contre-moules",
    "Autre anomalie moulage"
  ],
  FOUR_SECHAGE: [
    "Défaut d'alimentation électrique",
    "Absence / rupture de carburant (GPL / Gasoil)",
    "Anomalie brûleur / allumage thermique",
    "Température hors seuil nominal",
    "Convoyeur à mailles métallique bloqué",
    "Présence de débris ou bourrage",
    "Autre anomalie de séchage"
  ]
};

export const ProcedureDemarrageSection: React.FC<ProcedureDemarrageSectionProps> = ({ onWorkflowUnlocked }) => {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  
  // Horloge en temps réel pour l'horodatage automatique obligatoire
  const [liveClock, setLiveClock] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const d = new Date();
      setLiveClock(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const currentTimeStr = useMemo(() => liveClock.slice(0, 5), [liveClock]);

  // Checklists enregistrées
  const allChecklists = useLiveQuery(() => db.startupChecklists.orderBy('date').reverse().toArray()) || [];
  const checklistAujourdhui = useMemo(() => {
    return allChecklists.find(c => c.date === todayStr && c.statutValidation === 'VALIDE');
  }, [allChecklists, todayStr]);

  // Métadonnées d'identification
  const [formShift, setFormShift] = useState<ShiftType>('SHIFT_UNIQUE_JOURNEE');
  const [ligneProduction, setLigneProduction] = useState('Ligne Shuliy 4 Faces & Séchoir Continu');
  const [heureDebut, setHeureDebut] = useState('07:30');
  const [chefEquipeNom, setChefEquipeNom] = useState('Amadou Bâ');
  const [chefEquipeSignature, setChefEquipeSignature] = useState('Amadou BÂ - Visa Chef de Production');
  const [remarques, setRemarques] = useState('Tour de contrôle pré-opérationnel réalisé étape par étape.');

  // ── ÉTAT DES 6 POINTS OPÉRATIONNELS DU CLIENT ──
  // Point 1 : Alimentation électrique
  const [pt1Status, setPt1Status] = useState<'NON_VERIFIE' | 'RAS' | 'DISFONCTIONNEMENT'>('NON_VERIFIE');
  const [pt1Cause, setPt1Cause] = useState<string>(CAUSES_DEFAUT.ELECTRICITE[0]);
  const [pt1CausePerso, setPt1CausePerso] = useState<string>('');
  const [pt1Action, setPt1Action] = useState<'REPAREE' | 'ALERTE_ASSISTANTE'>('REPAREE');
  const [pt1AlerteEnvoyee, setPt1AlerteEnvoyee] = useState<boolean>(false);
  const [pt1Heure, setPt1Heure] = useState<string>('');

  // Point 2 : Pulpeur
  const [pt2Status, setPt2Status] = useState<'NON_VERIFIE' | 'RAS' | 'DISFONCTIONNEMENT'>('NON_VERIFIE');
  const [pt2VisuelPropre, setPt2VisuelPropre] = useState<boolean>(true);
  const [pt2AllumageOk, setPt2AllumageOk] = useState<boolean>(true);
  const [pt2MecanismeOk, setPt2MecanismeOk] = useState<boolean>(true);
  const [pt2Cause, setPt2Cause] = useState<string>(CAUSES_DEFAUT.PULPEUR[0]);
  const [pt2CausePerso, setPt2CausePerso] = useState<string>('');
  const [pt2Action, setPt2Action] = useState<'REPAREE' | 'ALERTE_ASSISTANTE'>('REPAREE');
  const [pt2AlerteEnvoyee, setPt2AlerteEnvoyee] = useState<boolean>(false);
  const [pt2Heure, setPt2Heure] = useState<string>('');

  // Point 3 : Homogénéisateur
  const [pt3Status, setPt3Status] = useState<'NON_VERIFIE' | 'RAS' | 'DISFONCTIONNEMENT'>('NON_VERIFIE');
  const [pt3VisuelPropre, setPt3VisuelPropre] = useState<boolean>(true);
  const [pt3AllumageOk, setPt3AllumageOk] = useState<boolean>(true);
  const [pt3MecanismeOk, setPt3MecanismeOk] = useState<boolean>(true);
  const [pt3Cause, setPt3Cause] = useState<string>(CAUSES_DEFAUT.HOMOGENEISATEUR[0]);
  const [pt3CausePerso, setPt3CausePerso] = useState<string>('');
  const [pt3Action, setPt3Action] = useState<'REPAREE' | 'ALERTE_ASSISTANTE'>('REPAREE');
  const [pt3AlerteEnvoyee, setPt3AlerteEnvoyee] = useState<boolean>(false);
  const [pt3Heure, setPt3Heure] = useState<string>('');

  // Point 4 : Machine de moulage
  const [pt4Status, setPt4Status] = useState<'NON_VERIFIE' | 'RAS' | 'DISFONCTIONNEMENT'>('NON_VERIFIE');
  const [pt4VisuelPropre, setPt4VisuelPropre] = useState<boolean>(true);
  const [pt4AllumageOk, setPt4AllumageOk] = useState<boolean>(true);
  const [pt4MecanismeOk, setPt4MecanismeOk] = useState<boolean>(true);
  const [pt4Cause, setPt4Cause] = useState<string>(CAUSES_DEFAUT.MOULAGE[0]);
  const [pt4CausePerso, setPt4CausePerso] = useState<string>('');
  const [pt4Action, setPt4Action] = useState<'REPAREE' | 'ALERTE_ASSISTANTE'>('REPAREE');
  const [pt4AlerteEnvoyee, setPt4AlerteEnvoyee] = useState<boolean>(false);
  const [pt4Heure, setPt4Heure] = useState<string>('');

  // Point 5 : Four de séchage
  const [pt5Status, setPt5Status] = useState<'NON_VERIFIE' | 'RAS' | 'DISFONCTIONNEMENT'>('NON_VERIFIE');
  const [pt5VisuelPropre, setPt5VisuelPropre] = useState<boolean>(true);
  const [pt5AllumageCarburantOk, setPt5AllumageCarburantOk] = useState<boolean>(true);
  const [pt5SystemeOk, setPt5SystemeOk] = useState<boolean>(true);
  const [pt5TemperatureOk, setPt5TemperatureOk] = useState<boolean>(true);
  const [pt5Cause, setPt5Cause] = useState<string>(CAUSES_DEFAUT.FOUR_SECHAGE[0]);
  const [pt5CausePerso, setPt5CausePerso] = useState<string>('');
  const [pt5Action, setPt5Action] = useState<'REPAREE' | 'ALERTE_ASSISTANTE'>('REPAREE');
  const [pt5AlerteEnvoyee, setPt5AlerteEnvoyee] = useState<boolean>(false);
  const [pt5Heure, setPt5Heure] = useState<string>('');

  // Point 6 : Bassin collecteur d'eau recyclée
  const [pt6Status, setPt6Status] = useState<'NON_VERIFIE' | 'VALIDE'>('NON_VERIFIE');
  const [pt6VisuelPropre, setPt6VisuelPropre] = useState<boolean>(true);
  const [pt6NiveauEau, setPt6NiveauEau] = useState<number>(2500); // Ex: 2500 L
  const [pt6UniteNiveau, setPt6UniteNiveau] = useState<'Litres' | 'm³'>('Litres');
  const [pt6PompageDisponible, setPt6PompageDisponible] = useState<boolean>(true);
  const [pt6Heure, setPt6Heure] = useState<string>('');

  // Détection si un point est débloqué (ordre séquentiel 1 à 6)
  const isPointUnlocked = (pointNum: number): boolean => {
    if (pointNum === 1) return true;
    if (pointNum === 2) return pt1Status !== 'NON_VERIFIE';
    if (pointNum === 3) return pt2Status !== 'NON_VERIFIE';
    if (pointNum === 4) return pt3Status !== 'NON_VERIFIE';
    if (pointNum === 5) return pt4Status !== 'NON_VERIFIE';
    if (pointNum === 6) return pt5Status !== 'NON_VERIFIE';
    return false;
  };

  // Compteur de points validés / conformes
  const pointsValidesCount = useMemo(() => {
    let count = 0;
    if (pt1Status === 'RAS' || (pt1Status === 'DISFONCTIONNEMENT' && pt1Action === 'REPAREE')) count++;
    if (pt2Status === 'RAS' || (pt2Status === 'DISFONCTIONNEMENT' && pt2Action === 'REPAREE')) count++;
    if (pt3Status === 'RAS' || (pt3Status === 'DISFONCTIONNEMENT' && pt3Action === 'REPAREE')) count++;
    if (pt4Status === 'RAS' || (pt4Status === 'DISFONCTIONNEMENT' && pt4Action === 'REPAREE')) count++;
    if (pt5Status === 'RAS' || (pt5Status === 'DISFONCTIONNEMENT' && pt5Action === 'REPAREE')) count++;
    if (pt6Status === 'VALIDE' && pt6VisuelPropre && pt6PompageDisponible && pt6NiveauEau > 0) count++;
    return count;
  }, [
    pt1Status, pt1Action,
    pt2Status, pt2Action,
    pt3Status, pt3Action,
    pt4Status, pt4Action,
    pt5Status, pt5Action,
    pt6Status, pt6VisuelPropre, pt6PompageDisponible, pt6NiveauEau
  ]);

  // Alerte résiduelle bloquante non réparée
  const hasAlerteBloquante = useMemo(() => {
    if (pt1Status === 'DISFONCTIONNEMENT' && pt1Action === 'ALERTE_ASSISTANTE') return true;
    if (pt2Status === 'DISFONCTIONNEMENT' && pt2Action === 'ALERTE_ASSISTANTE') return true;
    if (pt3Status === 'DISFONCTIONNEMENT' && pt3Action === 'ALERTE_ASSISTANTE') return true;
    if (pt4Status === 'DISFONCTIONNEMENT' && pt4Action === 'ALERTE_ASSISTANTE') return true;
    if (pt5Status === 'DISFONCTIONNEMENT' && pt5Action === 'ALERTE_ASSISTANTE') return true;
    if (pt6Status === 'VALIDE' && !pt6PompageDisponible) return true;
    return false;
  }, [
    pt1Status, pt1Action,
    pt2Status, pt2Action,
    pt3Status, pt3Action,
    pt4Status, pt4Action,
    pt5Status, pt5Action,
    pt6Status, pt6PompageDisponible
  ]);

  const canValidateChecklist = pointsValidesCount === 6 && !hasAlerteBloquante;

  // ── ENVOI DE NOTIFICATION D'ALERTE À L'ASSISTANT(E) ──
  const handleEnvoyerAlerte = async (pointNum: number, organe: string, cause: string) => {
    const alertId = `alerte-start-${Date.now()}`;
    const message = `🚨 ALERTE CRITIQUE DE DÉMARRAGE : ${organe} en dysfonctionnement constaté par ${chefEquipeNom} à ${currentTimeStr}. Cause identifiée : "${cause}". Réparation immédiate impossible sur le terrain. Intervention assistance requise.`;

    try {
      await db.notifications.add({
        id: alertId,
        type: 'production',
        title: `🚨 Alerte Démarrage Ligne : ${organe} (${currentTimeStr})`,
        message,
        date: new Date().toISOString(),
        heure: currentTimeStr,
        auteurNom: chefEquipeNom,
        auteurRole: 'RESPONSABLE_PRODUCTION',
        priorite: 'URGENTE',
        statutTraitement: 'NON_TRAITEE',
        isRead: false
      });

      // Audit log de l'incident
      await db.auditLogs.add({
        id: `audit-alert-${Date.now()}`,
        timestamp: new Date().toISOString(),
        userNom: chefEquipeNom,
        userRole: 'RESPONSABLE_PRODUCTION',
        action: 'ALERTE_INCIDENT_DEMARRAGE',
        entite: 'PROCEDURE_DEMARRAGE',
        description: message
      });

      if (pointNum === 1) setPt1AlerteEnvoyee(true);
      if (pointNum === 2) setPt2AlerteEnvoyee(true);
      if (pointNum === 3) setPt3AlerteEnvoyee(true);
      if (pointNum === 4) setPt4AlerteEnvoyee(true);
      if (pointNum === 5) setPt5AlerteEnvoyee(true);

      alert(`✅ Notification d'alerte transmise avec succès à l'assistant(e) et enregistrée dans le registre d'audit pour : ${organe}.`);
    } catch (err: any) {
      alert("Erreur lors de l'envoi de l'alerte : " + err?.message);
    }
  };

  // ── VALIDATION FORMELLE DU DÉMARRAGE ──
  const handleValiderDemarrage = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!canValidateChecklist) {
      if (hasAlerteBloquante) {
        alert("⚠️ Démarrage impossible : Une ou plusieurs pannes non réparées ont fait l'objet d'une alerte à l'assistant(e). La ligne ne peut pas démarrer tant que l'anomalie n'est pas levée.");
      } else {
        alert("⚠️ Procédure incomplète : Vous devez vérifier et renseigner les 6 points de contrôle opérationnels avant d'autoriser le démarrage.");
      }
      return;
    }

    const checklistId = `chk-start-${todayStr}-${Date.now()}`;
    const auditId = `audit-demarrage-${todayStr}-${Date.now()}`;

    // Conversion du niveau d'eau en Litres
    const niveauEauLitres = pt6UniteNiveau === 'm³' ? pt6NiveauEau * 1000 : pt6NiveauEau;

    const pointsOperationnelsData: OperationalCheckPoint[] = [
      {
        pointNum: 1,
        organe: 'Alimentation Électrique & TGBT',
        nom: 'Tension 380V & Disponibilité Électrique',
        statut: pt1Status === 'RAS' ? 'RAS' : 'DISFONCTIONNEMENT',
        visuelPropreteOk: true,
        allumageElectriciteOk: pt1Status === 'RAS',
        cause: pt1Status === 'DISFONCTIONNEMENT' ? (pt1CausePerso || pt1Cause) : undefined,
        actionPrise: pt1Status === 'DISFONCTIONNEMENT' ? pt1Action : undefined,
        alerteTransmise: pt1AlerteEnvoyee,
        heureAction: pt1Heure || currentTimeStr
      },
      {
        pointNum: 2,
        organe: 'Hydrapulpeur & Malaxeur',
        nom: 'Pulpeur (Propreté, Allumage, Mécanisme & Tuyau)',
        statut: pt2Status === 'RAS' ? 'RAS' : 'DISFONCTIONNEMENT',
        visuelPropreteOk: pt2VisuelPropre,
        allumageElectriciteOk: pt2AllumageOk,
        mecanismeOk: pt2MecanismeOk,
        cause: pt2Status === 'DISFONCTIONNEMENT' ? (pt2CausePerso || pt2Cause) : undefined,
        actionPrise: pt2Status === 'DISFONCTIONNEMENT' ? pt2Action : undefined,
        alerteTransmise: pt2AlerteEnvoyee,
        heureAction: pt2Heure || currentTimeStr
      },
      {
        pointNum: 3,
        organe: 'Homogénéisateur & Cuve de Pâte',
        nom: 'Homogénéisateur (Propreté, Brasseur & Pompe)',
        statut: pt3Status === 'RAS' ? 'RAS' : 'DISFONCTIONNEMENT',
        visuelPropreteOk: pt3VisuelPropre,
        allumageElectriciteOk: pt3AllumageOk,
        mecanismeOk: pt3MecanismeOk,
        cause: pt3Status === 'DISFONCTIONNEMENT' ? (pt3CausePerso || pt3Cause) : undefined,
        actionPrise: pt3Status === 'DISFONCTIONNEMENT' ? pt3Action : undefined,
        alerteTransmise: pt3AlerteEnvoyee,
        heureAction: pt3Heure || currentTimeStr
      },
      {
        pointNum: 4,
        organe: 'Machine de Moulage Rotative Shuliy',
        nom: 'Machine de Moulage (Propreté, Allumage & Mécanisme)',
        statut: pt4Status === 'RAS' ? 'RAS' : 'DISFONCTIONNEMENT',
        visuelPropreteOk: pt4VisuelPropre,
        allumageElectriciteOk: pt4AllumageOk,
        mecanismeOk: pt4MecanismeOk,
        cause: pt4Status === 'DISFONCTIONNEMENT' ? (pt4CausePerso || pt4Cause) : undefined,
        actionPrise: pt4Status === 'DISFONCTIONNEMENT' ? pt4Action : undefined,
        alerteTransmise: pt4AlerteEnvoyee,
        heureAction: pt4Heure || currentTimeStr
      },
      {
        pointNum: 5,
        organe: 'Four de Séchage & Chambre Thermique',
        nom: 'Four de Séchage (Allumage, Carburant, Système & Température)',
        statut: pt5Status === 'RAS' ? 'RAS' : 'DISFONCTIONNEMENT',
        visuelPropreteOk: pt5VisuelPropre,
        allumageElectriciteOk: pt5AllumageCarburantOk,
        mecanismeOk: pt5SystemeOk,
        cause: pt5Status === 'DISFONCTIONNEMENT' ? (pt5CausePerso || pt5Cause) : undefined,
        actionPrise: pt5Status === 'DISFONCTIONNEMENT' ? pt5Action : undefined,
        alerteTransmise: pt5AlerteEnvoyee,
        heureAction: pt5Heure || currentTimeStr
      },
      {
        pointNum: 6,
        organe: 'Bassin Collecteur d\'Eau Recyclée',
        nom: 'Bassin d\'Eau Recyclée (Niveau Relevé & Pompage Pulpeur)',
        statut: 'RAS',
        visuelPropreteOk: pt6VisuelPropre,
        niveauEauRecyclee: pt6NiveauEau,
        uniteNiveau: pt6UniteNiveau,
        pompageDisponible: pt6PompageDisponible,
        heureAction: pt6Heure || currentTimeStr
      }
    ];

    const newRecord: StartupChecklistRecord = {
      id: checklistId,
      date: todayStr,
      heureDebutChecklist: heureDebut,
      heureValidation: currentTimeStr,
      shift: formShift,
      ligneProduction,
      chefEquipeNom,
      chefEquipeSignature,
      statutValidation: 'VALIDE',
      itemsVerifies: {
        alimentationElectriqueTGBT: pt1Status === 'RAS' || pt1Action === 'REPAREE',
        arriveeEauPression: pt6PompageDisponible,
        pulpeurPropreteCuve: pt2Status === 'RAS' || pt2Action === 'REPAREE',
        pompesSousPression: pt3Status === 'RAS' || pt3Action === 'REPAREE',
        compresseurAirDemoulage: pt4Status === 'RAS' || pt4Action === 'REPAREE',
        moulesAluminiumPositionnes: pt4Status === 'RAS' || pt4Action === 'REPAREE',
        sechoirChambreThermique: pt5Status === 'RAS' || pt5Action === 'REPAREE',
        circuitBoucleFermeeEau: pt6VisuelPropre && pt6NiveauEau > 0,
        epiPortesPersonnel: true,
        autorisationChefEquipe: true
      },
      pointsOperationnels: pointsOperationnelsData,
      releveEauRecyclee: {
        niveau: pt6NiveauEau,
        unite: pt6UniteNiveau,
        niveauEnLitres: niveauEauLitres,
        pompageDisponible: pt6PompageDisponible
      },
      remarques,
      dateCreation: new Date().toISOString(),
      auditLogId: auditId
    };

    try {
      await db.startupChecklists.add(newRecord);

      // Audit log officiel
      await db.auditLogs.add({
        id: auditId,
        timestamp: new Date().toISOString(),
        userNom: chefEquipeNom,
        userRole: 'RESPONSABLE_PRODUCTION',
        action: 'VALIDATION_DEMARRAGE_LIGNE',
        entite: 'PROCEDURE_DEMARRAGE',
        description: `Check-list opérationnel validé (6/6 points conformes). Responsable: ${chefEquipeNom} à ${currentTimeStr}. Eau recyclée disponible relevée: ${pt6NiveauEau} ${pt6UniteNiveau} (${niveauEauLitres} L). Démarrage ligne Shuliy autorisé.`
      });

      // Notification détaillée à l'Assistante avec l'horodatage de chaque point vérifié
      const resumePoints = pointsOperationnelsData
        .map(p => `${p.pointNum}. ${p.organe} : ${p.statut === 'RAS' ? 'OK (RAS)' : 'Réparé'} à ${p.heureAction || currentTimeStr}`)
        .join('\n');
      await db.notifications.add({
        id: `notif-${Date.now()}`,
        type: 'production',
        title: `🟢 Check-list Démarrage Validé à ${currentTimeStr}`,
        message: `${chefEquipeNom} a validé les 6 points de démarrage :\n${resumePoints}\nEau recyclée relevée : ${pt6NiveauEau} ${pt6UniteNiveau}.\nPassage à l'Étape 2 (Expression des Besoins).`,
        date: new Date().toISOString(),
        heure: currentTimeStr,
        auteurNom: chefEquipeNom,
        auteurRole: 'RESPONSABLE_PRODUCTION',
        priorite: 'NORMALE',
        isRead: false
      });

      alert("✅ CHECK-LIST OPÉRATIONNEL VALIDÉ !\n\nLes 6 points sont conformes. Le procès-verbal est scellé. Vous passez automatiquement à l'Étape 2 (Fiche Opérationnelle & Expression des Besoins).");
      if (onWorkflowUnlocked) onWorkflowUnlocked();
    } catch (err: any) {
      alert("Erreur lors de l'enregistrement de la checklist : " + err?.message);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      
      {/* ── BANNIÈRE STATUT DU JOUR ── */}
      {checklistAujourdhui ? (
        <div className="bg-gradient-to-r from-emerald-950 via-emerald-900 to-slate-900 p-6 rounded-3xl text-white shadow-lg border border-emerald-500/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <span className="p-3.5 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                <CheckCircle2 className="w-8 h-8" />
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-full text-xs font-black bg-emerald-500 text-slate-950 uppercase tracking-wider">
                    Check-list Opérationnel Validé
                  </span>
                  <span className="text-xs text-emerald-300 font-bold">
                    Validé à {checklistAujourdhui.heureValidation} par {checklistAujourdhui.chefEquipeNom}
                  </span>
                </div>
                <h2 className="text-xl font-black text-white mt-1.5">
                  Ligne de Production Prête & Autorisée
                </h2>
                <p className="text-xs text-emerald-100/90 mt-1 max-w-2xl leading-relaxed">
                  Les 6 points opérationnels (Électricité, Pulpeur, Homogénéisateur, Moulage, Four de séchage, Bassin d'eau) 
                  ont été inspectés et scellés. Réserve d'eau relevée : <strong>{checklistAujourdhui.releveEauRecyclee?.niveauEnLitres ?? 2500} Litres</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => exportStartupChecklistPdf(checklistAujourdhui)}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
                title="Télécharger la fiche officielle en PDF sur ordinateur ou mobile"
              >
                <Download className="w-4 h-4" />
                <span>Télécharger PDF</span>
              </button>
              {onWorkflowUnlocked && (
                <button
                  type="button"
                  onClick={onWorkflowUnlocked}
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
                >
                  <span>Passer à l'Étape 2 (Fiche Op.)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* 6 indicateurs récapitulatifs */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 mt-5 pt-4 border-t border-emerald-700/50 text-xs">
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">1. Électricité</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" /> 380V Nominal
              </span>
            </div>
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">2. Pulpeur</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" /> Mécanisme OK
              </span>
            </div>
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">3. Homogénéisateur</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" /> Pompe Active
              </span>
            </div>
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">4. Moulage</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" /> Shuliy Prête
              </span>
            </div>
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">5. Four Séchage</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" /> Température OK
              </span>
            </div>
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">6. Eau Recyclée</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Droplets className="w-3.5 h-3.5 text-emerald-400" /> {checklistAujourdhui.releveEauRecyclee?.niveauEnLitres ?? 2500} L
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-orange-700 p-6 rounded-3xl text-white shadow-lg border border-amber-400/40">
          <div className="flex items-start gap-4">
            <span className="p-3.5 rounded-2xl bg-slate-950/30 text-amber-300 border border-amber-300/30 shrink-0">
              <AlertTriangle className="w-8 h-8 animate-pulse" />
            </span>
            <div>
              <span className="px-3 py-1 rounded-full text-xs font-black bg-slate-950 text-amber-300 uppercase tracking-wider inline-block">
                Étape 1 Obligatoire Avant Tout Démarrage
              </span>
              <h2 className="text-xl font-black text-white mt-1.5">
                Check-list Opérationnel des 6 Points de Sécurité
              </h2>
              <p className="text-xs sm:text-sm text-amber-100 mt-1 max-w-3xl leading-relaxed">
                Le Chef d'Équipe <strong>doit obligatoirement</strong> inspecter les 6 organes industriels. 
                Les heures d'exécution sont tracées automatiquement. En cas d'impossibilité de réparation immédiate, 
                une alerte doit être notifiée à l'assistant(e). Une fois validé, vous accédez à l'Étape 2 (Fiche Opérationnelle).
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── FORMULAIRE DU CHECK-LIST OPÉRATIONNEL ── */}
      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-slate-100 gap-3">
          <div>
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Horodatage Automatique en Temps Réel : <span className="font-mono bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">{liveClock}</span>
            </span>
            <h3 className="text-lg font-black text-slate-900 mt-1 flex items-center gap-2">
              <Power className="w-5 h-5 text-emerald-600" />
              Check-list Opérationnel (6 Organes de Production)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Vérification séquentielle stricte. Cocher "RAS / Ok" ou renseigner la cause et réparer / alerter.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Progression</span>
              <span className={`text-sm font-black ${canValidateChecklist ? 'text-emerald-600' : 'text-amber-600'}`}>
                {pointsValidesCount} / 6 Conformes
              </span>
            </div>
            <div className="w-28 h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
              <div 
                className={`h-full transition-all duration-300 ${canValidateChecklist ? 'bg-emerald-500' : 'bg-amber-500'}`}
                style={{ width: `${(pointsValidesCount / 6) * 100}%` }}
              />
            </div>
          </div>
        </div>

        <form onSubmit={handleValiderDemarrage} className="mt-6 space-y-6">
          
          {/* Métadonnées d'identification du responsable (Automatique & Contrôlé) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-200">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Ligne de Production *
              </label>
              <input
                type="text"
                value={ligneProduction}
                onChange={e => setLigneProduction(e.target.value)}
                className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300 bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Organisation du Shift *
              </label>
              <select
                value={formShift}
                onChange={e => setFormShift(e.target.value as ShiftType)}
                className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-300 bg-amber-50/50"
              >
                <option value="SHIFT_UNIQUE_JOURNEE">Shift Unique Journalier (08h00 – 17h00 • Pause 1h)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Personne Responsable Identifiée *
              </label>
              <input
                type="text"
                value={chefEquipeNom}
                onChange={e => setChefEquipeNom(e.target.value)}
                className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300 bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Heure Début Inspection Terrain *
              </label>
              <input
                type="time"
                value={heureDebut}
                onChange={e => setHeureDebut(e.target.value)}
                className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300 bg-white"
                required
              />
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════
              LES 6 POINTS OPÉRATIONNELS SELON DIRECTIVES EXACTES
          ═══════════════════════════════════════════════════════════════ */}
          <div className="space-y-4">
            
            {/* ── POINT 1 : ALIMENTATION ÉLECTRIQUE ── */}
            <div className={`p-5 rounded-2xl border transition-all ${
              pt1Status === 'RAS'
                ? 'bg-emerald-50/70 border-emerald-300'
                : pt1Status === 'DISFONCTIONNEMENT'
                ? pt1Action === 'REPAREE' ? 'bg-amber-50/70 border-amber-300' : 'bg-rose-50 border-rose-300'
                : 'bg-white border-slate-200'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-xl bg-slate-900 text-white font-black text-xs flex items-center justify-center">
                    1
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-500" />
                      Vérifier l'alimentation électrique
                    </h4>
                    <p className="text-xs text-slate-500">
                      Disponibilité de l'électricité avec la bonne tension nominale (380V ± 5% triphasé).
                    </p>
                  </div>
                </div>

                {/* Boutons de Statut */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setPt1Status('RAS');
                      setPt1Heure(liveClock);
                    }}
                    className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                      pt1Status === 'RAS'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-slate-100 hover:bg-emerald-50 text-slate-700'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>RAS / Ok</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPt1Status('DISFONCTIONNEMENT');
                      setPt1Heure(liveClock);
                    }}
                    className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                      pt1Status === 'DISFONCTIONNEMENT'
                        ? 'bg-rose-600 text-white shadow-sm'
                        : 'bg-slate-100 hover:bg-rose-50 text-slate-700'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Dysfonctionnement</span>
                  </button>
                </div>
              </div>

              {/* Bloc en cas de dysfonctionnement */}
              {pt1Status === 'DISFONCTIONNEMENT' && (
                <div className="mt-4 pt-4 border-t border-rose-200/60 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Cause identifiée du dysfonctionnement *
                    </label>
                    <select
                      value={pt1Cause}
                      onChange={e => setPt1Cause(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-medium"
                    >
                      {CAUSES_DEFAUT.ELECTRICITE.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    {pt1Cause === "Autre anomalie électrique" && (
                      <input
                        type="text"
                        placeholder="Précisez la cause..."
                        value={pt1CausePerso}
                        onChange={e => setPt1CausePerso(e.target.value)}
                        className="mt-2 w-full p-2 rounded-xl border border-slate-300 text-xs"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Action prise sur le terrain *
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPt1Action('REPAREE')}
                        className={`flex-1 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border transition-all ${
                          pt1Action === 'REPAREE'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>Panne réparée sur place</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPt1Action('ALERTE_ASSISTANTE')}
                        className={`flex-1 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border transition-all ${
                          pt1Action === 'ALERTE_ASSISTANTE'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        <span>Signaler à l'assistant(e)</span>
                      </button>
                    </div>

                    {pt1Action === 'ALERTE_ASSISTANTE' && (
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEnvoyerAlerte(1, "Alimentation Électrique", pt1CausePerso || pt1Cause)}
                          className="w-full py-2 px-3 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow"
                        >
                          <BellRing className="w-3.5 h-3.5" />
                          <span>{pt1AlerteEnvoyee ? 'Alerte Transmise [✓]' : 'Envoyer Notification d\'Alerte'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* ── POINT 2 : LE PULPEUR ── */}
            <div className={`p-5 rounded-2xl border transition-all ${
              !isPointUnlocked(2) ? 'opacity-60 bg-slate-50 border-slate-200' :
              pt2Status === 'RAS'
                ? 'bg-emerald-50/70 border-emerald-300'
                : pt2Status === 'DISFONCTIONNEMENT'
                ? pt2Action === 'REPAREE' ? 'bg-amber-50/70 border-amber-300' : 'bg-rose-50 border-rose-300'
                : 'bg-white border-slate-200'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-xl bg-slate-900 text-white font-black text-xs flex items-center justify-center">
                    2
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Cog className="w-4 h-4 text-emerald-600" />
                      Vérifier le pulpeur
                    </h4>
                    <p className="text-xs text-slate-500">
                      Absence de débris/saletés, allumage électrique et mécanisme (courroie, tambour, étanchéité tuyau).
                    </p>
                  </div>
                </div>

                {isPointUnlocked(2) && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPt2Status('RAS');
                        setPt2Heure(liveClock);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                        pt2Status === 'RAS'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-emerald-50 text-slate-700'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>RAS / Ok</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPt2Status('DISFONCTIONNEMENT');
                        setPt2Heure(liveClock);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                        pt2Status === 'DISFONCTIONNEMENT'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-rose-50 text-slate-700'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Panne</span>
                    </button>
                  </div>
                )}
              </div>

              {isPointUnlocked(2) && pt2Status !== 'NON_VERIFIE' && (
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs bg-slate-100/70 p-2.5 rounded-xl">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt2VisuelPropre}
                      onChange={e => setPt2VisuelPropre(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Absence de débris / saletés (Visuel)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt2AllumageOk}
                      onChange={e => setPt2AllumageOk(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Allumage / Électricité</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt2MecanismeOk}
                      onChange={e => setPt2MecanismeOk(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Mécanisme (Courroie, Tambour, Tuyau)</span>
                  </label>
                </div>
              )}

              {pt2Status === 'DISFONCTIONNEMENT' && (
                <div className="mt-4 pt-4 border-t border-rose-200/60 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Cause identifiée de la panne *
                    </label>
                    <select
                      value={pt2Cause}
                      onChange={e => setPt2Cause(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-medium"
                    >
                      {CAUSES_DEFAUT.PULPEUR.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Action prise sur le pulpeur *
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPt2Action('REPAREE')}
                        className={`flex-1 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border transition-all ${
                          pt2Action === 'REPAREE'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>Réparée sur place</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPt2Action('ALERTE_ASSISTANTE')}
                        className={`flex-1 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border transition-all ${
                          pt2Action === 'ALERTE_ASSISTANTE'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        <span>Signaler à l'assistant(e)</span>
                      </button>
                    </div>

                    {pt2Action === 'ALERTE_ASSISTANTE' && (
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEnvoyerAlerte(2, "Hydrapulpeur", pt2CausePerso || pt2Cause)}
                          className="w-full py-2 px-3 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow"
                        >
                          <BellRing className="w-3.5 h-3.5" />
                          <span>{pt2AlerteEnvoyee ? 'Alerte Transmise [✓]' : 'Envoyer Notification d\'Alerte'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* ── POINT 3 : L'HOMOGÉNÉISATEUR ── */}
            <div className={`p-5 rounded-2xl border transition-all ${
              !isPointUnlocked(3) ? 'opacity-60 bg-slate-50 border-slate-200' :
              pt3Status === 'RAS'
                ? 'bg-emerald-50/70 border-emerald-300'
                : pt3Status === 'DISFONCTIONNEMENT'
                ? pt3Action === 'REPAREE' ? 'bg-amber-50/70 border-amber-300' : 'bg-rose-50 border-rose-300'
                : 'bg-white border-slate-200'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-xl bg-slate-900 text-white font-black text-xs flex items-center justify-center">
                    3
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 text-indigo-600" />
                      Vérifier l'homogénéisateur
                    </h4>
                    <p className="text-xs text-slate-500">
                      Absence de débris/saletés, allumage électrique et mécanisme (brasseur, étanchéité de la pompe).
                    </p>
                  </div>
                </div>

                {isPointUnlocked(3) && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPt3Status('RAS');
                        setPt3Heure(liveClock);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                        pt3Status === 'RAS'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-emerald-50 text-slate-700'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>RAS / Ok</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPt3Status('DISFONCTIONNEMENT');
                        setPt3Heure(liveClock);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                        pt3Status === 'DISFONCTIONNEMENT'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-rose-50 text-slate-700'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Panne</span>
                    </button>
                  </div>
                )}
              </div>

              {isPointUnlocked(3) && pt3Status !== 'NON_VERIFIE' && (
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs bg-slate-100/70 p-2.5 rounded-xl">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt3VisuelPropre}
                      onChange={e => setPt3VisuelPropre(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Absence de débris (Visuel)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt3AllumageOk}
                      onChange={e => setPt3AllumageOk(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Arrivée Électricité</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt3MecanismeOk}
                      onChange={e => setPt3MecanismeOk(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Brasseur & Étanchéité Pompe</span>
                  </label>
                </div>
              )}

              {pt3Status === 'DISFONCTIONNEMENT' && (
                <div className="mt-4 pt-4 border-t border-rose-200/60 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Cause de la panne homogénéisateur *
                    </label>
                    <select
                      value={pt3Cause}
                      onChange={e => setPt3Cause(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-medium"
                    >
                      {CAUSES_DEFAUT.HOMOGENEISATEUR.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Action prise *
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPt3Action('REPAREE')}
                        className={`flex-1 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border transition-all ${
                          pt3Action === 'REPAREE'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>Réparée sur place</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPt3Action('ALERTE_ASSISTANTE')}
                        className={`flex-1 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border transition-all ${
                          pt3Action === 'ALERTE_ASSISTANTE'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        <span>Signaler à l'assistant(e)</span>
                      </button>
                    </div>

                    {pt3Action === 'ALERTE_ASSISTANTE' && (
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEnvoyerAlerte(3, "Homogénéisateur", pt3CausePerso || pt3Cause)}
                          className="w-full py-2 px-3 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow"
                        >
                          <BellRing className="w-3.5 h-3.5" />
                          <span>{pt3AlerteEnvoyee ? 'Alerte Transmise [✓]' : 'Envoyer Notification d\'Alerte'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* ── POINT 4 : LA MACHINE DE MOULAGE ── */}
            <div className={`p-5 rounded-2xl border transition-all ${
              !isPointUnlocked(4) ? 'opacity-60 bg-slate-50 border-slate-200' :
              pt4Status === 'RAS'
                ? 'bg-emerald-50/70 border-emerald-300'
                : pt4Status === 'DISFONCTIONNEMENT'
                ? pt4Action === 'REPAREE' ? 'bg-amber-50/70 border-amber-300' : 'bg-rose-50 border-rose-300'
                : 'bg-white border-slate-200'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-xl bg-slate-900 text-white font-black text-xs flex items-center justify-center">
                    4
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-blue-600" />
                      Vérifier la machine de moulage
                    </h4>
                    <p className="text-xs text-slate-500">
                      Absence de débris/saletés, allumage électrique et mécanisme Shuliy (rotation & contre-moules).
                    </p>
                  </div>
                </div>

                {isPointUnlocked(4) && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPt4Status('RAS');
                        setPt4Heure(liveClock);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                        pt4Status === 'RAS'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-emerald-50 text-slate-700'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>RAS / Ok</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPt4Status('DISFONCTIONNEMENT');
                        setPt4Heure(liveClock);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                        pt4Status === 'DISFONCTIONNEMENT'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-rose-50 text-slate-700'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Panne</span>
                    </button>
                  </div>
                )}
              </div>

              {isPointUnlocked(4) && pt4Status !== 'NON_VERIFIE' && (
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs bg-slate-100/70 p-2.5 rounded-xl">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt4VisuelPropre}
                      onChange={e => setPt4VisuelPropre(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Moules propres sans résidus (Visuel)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt4AllumageOk}
                      onChange={e => setPt4AllumageOk(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Arrivée Électrique</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt4MecanismeOk}
                      onChange={e => setPt4MecanismeOk(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Mécanisme Shuliy & Aspiration</span>
                  </label>
                </div>
              )}

              {pt4Status === 'DISFONCTIONNEMENT' && (
                <div className="mt-4 pt-4 border-t border-rose-200/60 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Cause identifiée de la panne moulage *
                    </label>
                    <select
                      value={pt4Cause}
                      onChange={e => setPt4Cause(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-medium"
                    >
                      {CAUSES_DEFAUT.MOULAGE.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Action prise *
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPt4Action('REPAREE')}
                        className={`flex-1 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border transition-all ${
                          pt4Action === 'REPAREE'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>Réparée sur place</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPt4Action('ALERTE_ASSISTANTE')}
                        className={`flex-1 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border transition-all ${
                          pt4Action === 'ALERTE_ASSISTANTE'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        <span>Signaler à l'assistant(e)</span>
                      </button>
                    </div>

                    {pt4Action === 'ALERTE_ASSISTANTE' && (
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEnvoyerAlerte(4, "Machine de Moulage", pt4CausePerso || pt4Cause)}
                          className="w-full py-2 px-3 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow"
                        >
                          <BellRing className="w-3.5 h-3.5" />
                          <span>{pt4AlerteEnvoyee ? 'Alerte Transmise [✓]' : 'Envoyer Notification d\'Alerte'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* ── POINT 5 : LE FOUR DE SÉCHAGE ── */}
            <div className={`p-5 rounded-2xl border transition-all ${
              !isPointUnlocked(5) ? 'opacity-60 bg-slate-50 border-slate-200' :
              pt5Status === 'RAS'
                ? 'bg-emerald-50/70 border-emerald-300'
                : pt5Status === 'DISFONCTIONNEMENT'
                ? pt5Action === 'REPAREE' ? 'bg-amber-50/70 border-amber-300' : 'bg-rose-50 border-rose-300'
                : 'bg-white border-slate-200'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-xl bg-slate-900 text-white font-black text-xs flex items-center justify-center">
                    5
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Flame className="w-4 h-4 text-orange-600" />
                      Vérifier le four de séchage
                    </h4>
                    <p className="text-xs text-slate-500">
                      Absence de débris, allumage électricité ou carburant, système de chauffe et température nominale.
                    </p>
                  </div>
                </div>

                {isPointUnlocked(5) && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPt5Status('RAS');
                        setPt5Heure(liveClock);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                        pt5Status === 'RAS'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-emerald-50 text-slate-700'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>RAS / Ok</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPt5Status('DISFONCTIONNEMENT');
                        setPt5Heure(liveClock);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                        pt5Status === 'DISFONCTIONNEMENT'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-rose-50 text-slate-700'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Panne</span>
                    </button>
                  </div>
                )}
              </div>

              {isPointUnlocked(5) && pt5Status !== 'NON_VERIFIE' && (
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs bg-slate-100/70 p-2.5 rounded-xl">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt5VisuelPropre}
                      onChange={e => setPt5VisuelPropre(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Tunnel propre sans débris</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt5AllumageCarburantOk}
                      onChange={e => setPt5AllumageCarburantOk(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Électricité & Carburant disponible</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt5SystemeOk}
                      onChange={e => setPt5SystemeOk(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Système convoyeur fonctionnel</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pt5TemperatureOk}
                      onChange={e => setPt5TemperatureOk(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span className="font-bold">Température conforme</span>
                  </label>
                </div>
              )}

              {pt5Status === 'DISFONCTIONNEMENT' && (
                <div className="mt-4 pt-4 border-t border-rose-200/60 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Cause identifiée four de séchage *
                    </label>
                    <select
                      value={pt5Cause}
                      onChange={e => setPt5Cause(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-medium"
                    >
                      {CAUSES_DEFAUT.FOUR_SECHAGE.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Action prise *
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPt5Action('REPAREE')}
                        className={`flex-1 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border transition-all ${
                          pt5Action === 'REPAREE'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>Réparée / Carburant corrigé</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPt5Action('ALERTE_ASSISTANTE')}
                        className={`flex-1 p-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border transition-all ${
                          pt5Action === 'ALERTE_ASSISTANTE'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        <span>Signaler à l'assistant(e)</span>
                      </button>
                    </div>

                    {pt5Action === 'ALERTE_ASSISTANTE' && (
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEnvoyerAlerte(5, "Four de Séchage", pt5CausePerso || pt5Cause)}
                          className="w-full py-2 px-3 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow"
                        >
                          <BellRing className="w-3.5 h-3.5" />
                          <span>{pt5AlerteEnvoyee ? 'Alerte Transmise [✓]' : 'Envoyer Notification d\'Alerte'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* ── POINT 6 : BASSIN COLLECTEUR D'EAU RECYCLÉE (RELEVÉ OBLIGATOIRE) ── */}
            <div className={`p-5 rounded-2xl border transition-all ${
              !isPointUnlocked(6) ? 'opacity-60 bg-slate-50 border-slate-200' :
              pt6Status === 'VALIDE' && pt6PompageDisponible
                ? 'bg-blue-50/70 border-blue-300'
                : 'bg-white border-slate-200'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-xl bg-blue-900 text-white font-black text-xs flex items-center justify-center">
                    6
                  </span>
                  <div>
                    <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Droplets className="w-4 h-4 text-blue-600" />
                      Vérifier le niveau du bassin collecteur d'eau recyclée
                    </h4>
                    <p className="text-xs text-slate-500">
                      Absence de débris, relevé du niveau d'eau et vérification du pompage pour alimenter l'hydropulpeur.
                    </p>
                  </div>
                </div>

                {isPointUnlocked(6) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPt6Status('VALIDE');
                      setPt6Heure(liveClock);
                    }}
                    className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 transition-all ${
                      pt6Status === 'VALIDE'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Valider Relevé Eau</span>
                  </button>
                )}
              </div>

              {isPointUnlocked(6) && (
                <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  {/* Relevé du niveau */}
                  <div className="bg-white p-3 rounded-xl border border-blue-200 shadow-xs">
                    <label className="block font-bold text-slate-800 mb-1">
                      Niveau d'eau recyclée disponible *
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step={pt6UniteNiveau === 'm³' ? "0.1" : "50"}
                        value={pt6NiveauEau}
                        onChange={e => {
                          setPt6NiveauEau(Number(e.target.value) || 0);
                          setPt6Status('VALIDE');
                          setPt6Heure(liveClock);
                        }}
                        className="w-full font-black text-sm p-2 rounded-xl border border-blue-300 text-blue-950 bg-blue-50/30"
                        required
                      />
                      <select
                        value={pt6UniteNiveau}
                        onChange={e => setPt6UniteNiveau(e.target.value as 'Litres' | 'm³')}
                        className="p-2 rounded-xl border border-slate-300 font-bold bg-white text-xs shrink-0"
                      >
                        <option value="Litres">Litres</option>
                        <option value="m³">m³</option>
                      </select>
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Équivalent : {pt6UniteNiveau === 'm³' ? `${pt6NiveauEau * 1000} Litres` : `${(pt6NiveauEau / 1000).toFixed(2)} m³`}
                    </span>
                  </div>

                  {/* Contrôle visuel propreté */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col justify-center">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pt6VisuelPropre}
                        onChange={e => setPt6VisuelPropre(e.target.checked)}
                        className="rounded text-blue-600 w-4 h-4"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block">Absence de débris ou saletés</span>
                        <span className="text-[10px] text-slate-500">Bassin et grilles filtrantes propres</span>
                      </div>
                    </label>
                  </div>

                  {/* Disponibilité système de pompage */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col justify-center">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pt6PompageDisponible}
                        onChange={e => setPt6PompageDisponible(e.target.checked)}
                        className="rounded text-emerald-600 w-4 h-4"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block">Pompage Opérationnel</span>
                        <span className="text-[10px] text-slate-500">Alimentation vers hydropulpeur prête</span>
                      </div>
                    </label>
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* Visa & Signature Chef d'Équipe */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 bg-indigo-50/50 rounded-2xl border border-indigo-100">
            <div>
              <label className="block text-xs font-bold text-indigo-950 mb-1">
                Nom du Responsable de Vérification *
              </label>
              <input
                type="text"
                value={chefEquipeNom}
                onChange={e => setChefEquipeNom(e.target.value)}
                className="w-full text-xs font-black p-2.5 rounded-xl border border-indigo-200 bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-indigo-950 mb-1">
                Visa Numérique / Signature Solennelle *
              </label>
              <input
                type="text"
                value={chefEquipeSignature}
                onChange={e => setChefEquipeSignature(e.target.value)}
                className="w-full text-xs font-black p-2.5 rounded-xl border border-indigo-200 bg-white"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-indigo-950 mb-1">
                Remarques & Observations Générales
              </label>
              <textarea
                value={remarques}
                onChange={e => setRemarques(e.target.value)}
                rows={2}
                className="w-full text-xs font-medium p-2.5 rounded-xl border border-indigo-200 bg-white"
                placeholder="Renseignez toute observation constatée lors de l'inspection des organes..."
              />
            </div>
          </div>

          {/* Bouton de Validation */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-slate-500">
              {!canValidateChecklist ? (
                <span className="flex items-center gap-1.5 text-amber-600 font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {hasAlerteBloquante
                    ? "Panne non réparée en alerte : Le démarrage est bloqué."
                    : "Complétez les 6 points pour autoriser le démarrage et débloquer l'Étape 2."}
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-emerald-600 font-bold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Les 6 points sont conformes. Prêt pour le démarrage et l'Étape 2.
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={!canValidateChecklist}
              className={`px-6 py-3.5 rounded-2xl font-black text-xs flex items-center justify-center gap-2 shadow-lg transition-all ${
                canValidateChecklist
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white active:scale-95 cursor-pointer shadow-emerald-500/20'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Valider le Check-list & Passer à l'Étape 2 (Fiche Opérationnelle)</span>
            </button>
          </div>
        </form>
      </div>

      {/* ── HISTORIQUE DES AUDITS DE DÉMARRAGE ── */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
        <h3 className="text-sm font-black text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
          <History className="w-4 h-4 text-indigo-600" />
          <span>Registre d'Audit Horodaté des Démarrages</span>
        </h3>

        {allChecklists.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            Aucun historique de démarrage pour l'instant.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 text-xs">
            {allChecklists.slice(0, 5).map(item => (
              <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-indigo-900">{item.id}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                      {item.statutValidation}
                    </span>
                    <span className="text-slate-400 font-medium">
                      Date : {item.date} • {item.heureDebutChecklist} → {item.heureValidation}
                    </span>
                    {item.releveEauRecyclee && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-100 text-blue-800 flex items-center gap-1">
                        <Droplets className="w-3 h-3" />
                        Eau : {item.releveEauRecyclee.niveauEnLitres} L
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600 text-[11px] mt-0.5">
                    Responsable : <strong>{item.chefEquipeNom}</strong> ({item.chefEquipeSignature}) • {item.ligneProduction}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => exportStartupChecklistPdf(item)}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] inline-flex items-center gap-1 transition-all shadow-xs cursor-pointer"
                    title="Télécharger cette checklist en PDF"
                  >
                    <Download className="w-3 h-3" />
                    <span>PDF</span>
                  </button>
                  <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200">
                    Audit certifié
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
};
