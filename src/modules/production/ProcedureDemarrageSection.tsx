import React, { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { StartupChecklistRecord, ShiftType } from '../../types';
import { 
  ShieldCheck, Power, AlertTriangle, CheckCircle2, Clock, 
  UserCheck, FileText, Check, AlertOctagon, History, Printer, Sparkles, ChevronRight,
  Lock, Unlock, Download
} from 'lucide-react';
import { exportStartupChecklistPdf } from '../../services/pdfExport';

interface ProcedureDemarrageSectionProps {
  onWorkflowUnlocked?: () => void;
}

interface StepDefinition {
  num: number;
  key: keyof StartupChecklistRecord['itemsVerifies'];
  organe: string;
  label: string;
  detail: string;
  norme: string;
}

const STARTUP_STEPS: StepDefinition[] = [
  {
    num: 1,
    key: 'alimentationElectriqueTGBT',
    organe: 'TGBT & Armoire Générale',
    label: 'Alimentation électrique armoire TGBT (380V)',
    detail: 'Vérifier la tension triphasée stable (380V / 50Hz), disjoncteurs moteurs enclenchés, absence de voyant rouge de défaut de phase ou de terre.',
    norme: 'Tension 380V ± 5% • Voyant vert présence tension'
  },
  {
    num: 2,
    key: 'arriveeEauPression',
    organe: 'Circuit Hydraulique & Eau',
    label: 'Arrivée d’eau industrielle & pression nominale',
    detail: 'Ouvrir la vanne principale du réseau d’eau, contrôler la pression au manomètre, s’assurer que la réserve de stockage d’eau industrielle est à niveau.',
    norme: 'Pression min 3.0 bars • Cuve eau ≥ 75%'
  },
  {
    num: 3,
    key: 'pulpeurPropreteCuve',
    organe: 'Hydrapulpeur & Malaxeur',
    label: 'Hydrapulpeur vide, propre et pales libres',
    detail: 'Inspection visuelle interne : absence de corps étrangers (métaux, plastique, ficelles), rotor tournant librement sans frottement mécanique, vanne de fond fermée.',
    norme: 'Cuve 0 débris rigide • Rotor libre de rotation'
  },
  {
    num: 4,
    key: 'pompesSousPression',
    organe: 'Pompes Pâte & Aspiration Vide',
    label: 'Pompes sous pression & système de vide',
    detail: 'Amorçage de la pompe de refoulement de pâte vérifié, contrôle de la pompe à vide et étanchéité des tuyauteries vers le tambour rotatif.',
    norme: 'Aspiration vide : -0.06 à -0.08 MPa'
  },
  {
    num: 5,
    key: 'compresseurAirDemoulage',
    organe: 'Pneumatique & Compresseur',
    label: 'Compresseur d’air démoulage (6-8 bars)',
    detail: 'Mise sous pression de la cuve d’air comprimé servant au soufflage et démoulage automatique des alvéoles, purgeur de condensats vidé.',
    norme: 'Pression régulée entre 6.0 et 8.0 bars'
  },
  {
    num: 6,
    key: 'moulesAluminiumPositionnes',
    organe: 'Tambour & Moules Shuliy',
    label: 'Moules aluminium positionnés, propres et fixés',
    detail: 'Vérification de la propreté des 4 ou 8 faces de moules 30 alvéoles, tamis inox non perforés, vis de fixation serrées, contre-moules alignés.',
    norme: 'Tamis inox 100% intacts • 0 jeu d’alignement'
  },
  {
    num: 7,
    key: 'sechoirChambreThermique',
    organe: 'Séchoir Continu & Tunnel',
    label: 'Séchoir chambre thermique & convoyeur à mailles',
    detail: 'Chambre de séchage propre et vide de tout débris carton, brûleurs/résistances prêts, convoyeur à mailles métallique lubrifié et libre.',
    norme: 'Température préchauffage 120°C - 160°C'
  },
  {
    num: 8,
    key: 'circuitBoucleFermeeEau',
    organe: 'Décantation & Recyclage Eau',
    label: 'Circuit boucle fermée eau de décantation prêt',
    detail: 'Bassin de décantation et filtre d’égouttage en état de marche pour récupération continue de 100% des eaux d’aspiration du moulage.',
    norme: 'Évacuation zéro rejet polluant • Recyclage 100%'
  },
  {
    num: 9,
    key: 'epiPortesPersonnel',
    organe: 'Sécurité & Équipe au Poste',
    label: 'EPI obligatoires portés par tous les opérateurs',
    detail: 'Tous les membres de l’équipe de quart portent obligatoirement gants anti-coupure, chaussures de sécurité coquées, lunettes et protections auditives.',
    norme: '100% opérateurs équipés • Registre sécurité émargé'
  },
  {
    num: 10,
    key: 'autorisationChefEquipe',
    organe: 'Visa Final & Direction',
    label: 'Autorisation formelle Chef d’Équipe & Démarrage',
    detail: 'Validation solennelle du Chef d’Équipe après contrôle physique complet. Enclenchement du gyrophare d’avertissement sonore avant rotation des moteurs.',
    norme: 'Visa obligatoire • Horodatage audit certifié'
  }
];

export const ProcedureDemarrageSection: React.FC<ProcedureDemarrageSectionProps> = ({ onWorkflowUnlocked }) => {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const currentTimeStr = useMemo(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }, []);

  // Checklists enregistrées
  const allChecklists = useLiveQuery(() => db.startupChecklists.orderBy('date').reverse().toArray()) || [];
  const checklistAujourdhui = useMemo(() => {
    return allChecklists.find(c => c.date === todayStr && c.statutValidation === 'VALIDE');
  }, [allChecklists, todayStr]);

  // Formulaire de saisie de la checklist
  const [formShift, setFormShift] = useState<ShiftType>('SHIFT_UNIQUE_JOURNEE');
  const [ligneProduction, setLigneProduction] = useState('Ligne 1 - Mouleuse Rotative Shuliy SL-4-4 & Séchoir Continu');
  const [heureDebut, setHeureDebut] = useState('07:45');
  const [heureValidation, setHeureValidation] = useState(currentTimeStr);
  const [chefEquipeNom, setChefEquipeNom] = useState('Amadou Bâ');
  const [chefEquipeSignature, setChefEquipeSignature] = useState('Amadou BÂ - Visa Responsable de Production');
  const [remarques, setRemarques] = useState('Inspection physique séquentielle réalisée étape par étape.');

  // Les 10 points de contrôle obligatoires : TOUS INITIALISÉS À FALSE (règle stricte)
  const [checks, setChecks] = useState<Record<keyof StartupChecklistRecord['itemsVerifies'], boolean>>({
    alimentationElectriqueTGBT: false,
    arriveeEauPression: false,
    pulpeurPropreteCuve: false,
    pompesSousPression: false,
    compresseurAirDemoulage: false,
    moulesAluminiumPositionnes: false,
    sechoirChambreThermique: false,
    circuitBoucleFermeeEau: false,
    epiPortesPersonnel: false,
    autorisationChefEquipe: false,
  });

  // Détection de déverrouillage séquentiel pour chaque étape
  const isStepUnlocked = (index: number): boolean => {
    if (index === 0) return true; // Étape 1 toujours accessible
    for (let i = 0; i < index; i++) {
      const stepKey = STARTUP_STEPS[i].key;
      if (!checks[stepKey]) return false;
    }
    return true;
  };

  // Bascule séquentielle stricte
  const handleStepToggle = (index: number) => {
    const step = STARTUP_STEPS[index];
    const isCurrentlyChecked = checks[step.key];

    if (!isCurrentlyChecked) {
      // Tentative de cocher
      if (!isStepUnlocked(index)) {
        // Trouver la première étape manquante
        let missingIndex = 0;
        for (let i = 0; i < index; i++) {
          if (!checks[STARTUP_STEPS[i].key]) {
            missingIndex = i;
            break;
          }
        }
        const missingStep = STARTUP_STEPS[missingIndex];
        alert(`🔒 CONTRÔLE SÉQUENTIEL OBLIGATOIRE :\n\nVous ne pouvez pas valider l'étape ${step.num} ("${step.organe}") tant que l'étape ${missingStep.num} ("${missingStep.organe}") n'a pas été physiquement contrôlée et validée !`);
        return;
      }

      // Valider l'étape
      setChecks(prev => ({ ...prev, [step.key]: true }));
    } else {
      // Décocher : cascade de réinitialisation pour toutes les étapes suivantes
      setChecks(prev => {
        const next = { ...prev };
        for (let i = index; i < STARTUP_STEPS.length; i++) {
          next[STARTUP_STEPS[i].key] = false;
        }
        return next;
      });
    }
  };

  const checkedCount = useMemo(() => {
    return Object.values(checks).filter(Boolean).length;
  }, [checks]);

  const allItemsChecked = checkedCount === STARTUP_STEPS.length;

  const handleValiderDemarrage = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!allItemsChecked) {
      alert("⚠️ Procédure incomplète : Tous les 10 points de contrôle doivent être vérifiés et cochés séquentiellement avant d'autoriser le démarrage de la ligne.");
      return;
    }

    const checklistId = `chk-start-${todayStr}-${Date.now()}`;
    const auditId = `audit-demarrage-${todayStr}-${Date.now()}`;

    const newRecord: StartupChecklistRecord = {
      id: checklistId,
      date: todayStr,
      heureDebutChecklist: heureDebut,
      heureValidation: heureValidation || currentTimeStr,
      shift: formShift,
      ligneProduction,
      chefEquipeNom,
      chefEquipeSignature,
      statutValidation: 'VALIDE',
      itemsVerifies: { ...checks },
      remarques,
      dateCreation: new Date().toISOString(),
      auditLogId: auditId
    };

    try {
      await db.startupChecklists.add(newRecord);

      // Audit Log officiel de démarrage de ligne
      await db.auditLogs.add({
        id: auditId,
        timestamp: new Date().toISOString(),
        userNom: chefEquipeNom,
        userRole: 'RESPONSABLE_PRODUCTION',
        action: 'VALIDATION_DEMARRAGE_LIGNE',
        entite: 'PROCEDURE_DEMARRAGE',
        description: `Validation formelle de la procédure et checklist de démarrage sur ${ligneProduction}. Début inspection: ${heureDebut}, Validation finale: ${heureValidation}. 10/10 points vérifiés conformes séquentiellement par ${chefEquipeNom} (Visa: ${chefEquipeSignature}).`
      });

      // Notification système
      await db.notifications.add({
        id: `notif-${Date.now()}`,
        type: 'production',
        title: '🟢 Ligne de Production Autorisée au Démarrage',
        message: `${chefEquipeNom} a validé la checklist séquentielle et autorisé le démarrage de ${ligneProduction} (${heureValidation}).`,
        date: new Date().toISOString(),
        isRead: false
      });

      alert("✅ Procédure de démarrage validée avec succès ! L'audit officiel a été enregistré et la ligne est autorisée au travail.");
      if (onWorkflowUnlocked) onWorkflowUnlocked();
    } catch (err: any) {
      alert("Erreur lors de l'enregistrement : " + err?.message);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      
      {/* ── BANNIÈRE STATUT DU JOUR : VALIDÉ OU EN ATTENTE ── */}
      {checklistAujourdhui ? (
        <div className="bg-gradient-to-r from-emerald-950 via-emerald-900 to-slate-900 p-6 rounded-3xl text-white shadow-lg border border-emerald-500/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <span className="p-3.5 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-400/30 shrink-0">
                <CheckCircle2 className="w-8 h-8" />
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-full text-xs font-black bg-emerald-500 text-slate-950 uppercase tracking-wider">
                    Ligne Autorisée & Opérationnelle
                  </span>
                  <span className="text-xs text-emerald-300 font-bold">
                    Date : {checklistAujourdhui.date} • Heure de validation : {checklistAujourdhui.heureValidation}
                  </span>
                </div>
                <h2 className="text-xl font-black text-white mt-1.5">
                  Procédure & Checklist de Démarrage Validée A à Z
                </h2>
                <p className="text-xs text-emerald-200 mt-1 max-w-2xl">
                  Inspecté et validé par <strong>{checklistAujourdhui.chefEquipeNom}</strong> ({checklistAujourdhui.chefEquipeSignature}).
                  Tous les 10 organes industriels ont été contrôlés et déclarés conformes selon la séquence stricte.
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
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/20 flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimer</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mt-5 pt-4 border-t border-emerald-700/50 text-xs">
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">TGBT Électrique</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" /> 380V Actif
              </span>
            </div>
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">Pression Eau</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" /> Nominale
              </span>
            </div>
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">Pulpeur & Pales</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" /> Propre & Libre
              </span>
            </div>
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">Pompes & Vide</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" /> Sous Pression
              </span>
            </div>
            <div className="bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-600/30">
              <span className="text-emerald-300 text-[10px] uppercase font-bold block">Compresseur Air</span>
              <span className="text-white font-black flex items-center gap-1 mt-0.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" /> 6-8 Bars OK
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
                Checklist & Contrôle Séquentiel Strict en Attente
              </h2>
              <p className="text-xs sm:text-sm text-amber-100 mt-1 max-w-3xl leading-relaxed">
                Le chef d'équipe <strong>doit obligatoirement</strong> valider les 10 points de contrôle dans l'ordre séquentiel 
                (de 1 à 10). Aucune étape ne peut être sautée. Chaque étape validée déverrouille la suivante et alimente un 
                <strong> audit opérationnel horodaté</strong>.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── FORMULAIRE OFFICIEL DE LA CHECKLIST DE DÉMARRAGE ── */}
      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-slate-100 gap-3">
          <div>
            <span className="text-[11px] font-black uppercase tracking-wider text-indigo-600">
              Protocole Industriel Shuliy & Séchoir
            </span>
            <h3 className="text-lg font-black text-slate-900 mt-0.5 flex items-center gap-2">
              <Power className="w-5 h-5 text-emerald-600" />
              Check-list Séquentielle des Organes de Production
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              10 points de sécurité stricts. Vous devez valider chaque étape pour débloquer la suivante.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Progression</span>
              <span className={`text-sm font-black ${allItemsChecked ? 'text-emerald-600' : 'text-amber-600'}`}>
                {checkedCount} / {STARTUP_STEPS.length} Validés
              </span>
            </div>
            <div className="w-24 h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
              <div 
                className={`h-full transition-all duration-300 ${allItemsChecked ? 'bg-emerald-500' : 'bg-amber-500'}`}
                style={{ width: `${(checkedCount / STARTUP_STEPS.length) * 100}%` }}
              />
            </div>
          </div>
        </div>

        <form onSubmit={handleValiderDemarrage} className="mt-6 space-y-6">
          
          {/* Métadonnées du quart et horaires */}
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
                Heure Début Contrôle Terrain *
              </label>
              <input
                type="time"
                value={heureDebut}
                onChange={e => setHeureDebut(e.target.value)}
                className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300 bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Heure Validation Prévue *
              </label>
              <input
                type="time"
                value={heureValidation}
                onChange={e => setHeureValidation(e.target.value)}
                className="w-full text-xs font-black p-2.5 rounded-xl border border-slate-300 bg-white"
                required
              />
            </div>
          </div>

          {/* Grille Séquentielle des 10 étapes de contrôle */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">
                Séquence Obligatoire de Vérification (1 à 10)
              </h4>
              <span className="text-[11px] text-slate-500 font-medium">
                💡 Cliquez sur chaque étape pour la valider ou la réinitialiser
              </span>
            </div>

            <div className="space-y-3">
              {STARTUP_STEPS.map((step, idx) => {
                const isChecked = checks[step.key];
                const unlocked = isStepUnlocked(idx);
                const isNextToValidate = unlocked && !isChecked;

                return (
                  <div
                    key={step.key}
                    onClick={() => handleStepToggle(idx)}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer select-none flex items-start gap-4 ${
                      isChecked
                        ? 'bg-emerald-50/80 border-emerald-300 text-slate-900 shadow-sm'
                        : isNextToValidate
                        ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-300 text-slate-900 shadow-sm'
                        : 'bg-slate-50/60 border-slate-200 text-slate-400 opacity-75 hover:opacity-90'
                    }`}
                  >
                    {/* Icône de statut séquentiel */}
                    <div className="shrink-0 mt-0.5">
                      {isChecked ? (
                        <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow">
                          <Check className="w-5 h-5 stroke-[3]" />
                        </span>
                      ) : isNextToValidate ? (
                        <span className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center animate-pulse shadow">
                          <Unlock className="w-4 h-4" />
                        </span>
                      ) : (
                        <span className="w-8 h-8 rounded-xl bg-slate-200 text-slate-500 flex items-center justify-center">
                          <Lock className="w-4 h-4" />
                        </span>
                      )}
                    </div>

                    {/* Contenu de l'étape */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <div className="flex items-center gap-2">
                          <span className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                            isChecked
                              ? 'bg-emerald-200/70 text-emerald-900'
                              : isNextToValidate
                              ? 'bg-amber-200 text-amber-900'
                              : 'bg-slate-200 text-slate-600'
                          }`}>
                            Étape {step.num}
                          </span>
                          <span className="text-xs font-bold text-slate-500">
                            {step.organe}
                          </span>
                        </div>

                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                          isChecked 
                            ? 'bg-emerald-100 text-emerald-800 font-bold' 
                            : 'bg-slate-200/80 text-slate-600'
                        }`}>
                          Norme : {step.norme}
                        </span>
                      </div>

                      <h5 className={`text-sm font-black mt-1 ${isChecked ? 'text-emerald-950' : isNextToValidate ? 'text-slate-950 font-black' : 'text-slate-600'}`}>
                        {step.label}
                      </h5>

                      <p className={`text-xs mt-1 leading-relaxed ${isChecked ? 'text-slate-600' : isNextToValidate ? 'text-slate-700' : 'text-slate-500'}`}>
                        {step.detail}
                      </p>
                    </div>

                    {/* Étiquette d'action */}
                    <div className="shrink-0 text-right hidden sm:block">
                      {isChecked ? (
                        <span className="text-xs font-black text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-4 h-4" /> Validé
                        </span>
                      ) : isNextToValidate ? (
                        <span className="text-xs font-black text-amber-700 uppercase tracking-wide">
                          À valider →
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
                          <Lock className="w-3.5 h-3.5" /> En attente
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Visa & Signature Chef d'Équipe */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 bg-indigo-50/50 rounded-2xl border border-indigo-100">
            <div>
              <label className="block text-xs font-bold text-indigo-950 mb-1">
                Nom du Chef d'Équipe Responsable *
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
                Visa Numérique / Signature Chef d'Équipe *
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
                placeholder="Renseignez ici toute particularité constatée lors du tour d'inspection..."
              />
            </div>
          </div>

          {/* Bouton de Validation Solennelle */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-slate-500">
              {!allItemsChecked ? (
                <span className="flex items-center gap-1.5 text-amber-600 font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Validez les 10 étapes dans l'ordre pour débloquer la validation officielle.
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-emerald-600 font-bold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Tous les 10 organes sont validés. Prêt pour l'autorisation de démarrage.
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={!allItemsChecked}
              className={`px-6 py-3.5 rounded-2xl font-black text-xs flex items-center justify-center gap-2 shadow-lg transition-all ${
                allItemsChecked
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white active:scale-95 cursor-pointer shadow-emerald-500/20'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Valider & Autoriser le Démarrage de la Ligne</span>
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
                  </div>
                  <p className="text-slate-600 text-[11px] mt-0.5">
                    Responsable de Production : <strong>{item.chefEquipeNom}</strong> ({item.chefEquipeSignature}) • {item.ligneProduction}
                  </p>
                  {item.remarques && (
                    <p className="text-slate-500 text-[10px] italic mt-0.5">
                      « {item.remarques} »
                    </p>
                  )}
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
