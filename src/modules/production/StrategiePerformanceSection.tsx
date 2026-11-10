import React, { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEFAULT_FACTORY_PARAMETERS } from '../../db/database';
import { PerformanceSemesterRecord } from '../../types';
import { 
  Award, TrendingUp, ShieldCheck, AlertTriangle, CheckCircle2, 
  Sparkles, DollarSign, Calculator, Lock, Sliders, Check, AlertOctagon,
  FileCheck, Users, Printer
} from 'lucide-react';

export const StrategiePerformanceSection: React.FC = () => {
  const semesters = useLiveQuery(() => db.performanceSemesters.toArray()) || [];
  const settingsList = useLiveQuery(() => db.factorySettings.toArray()) || [];
  const factorySettings = settingsList[0] || DEFAULT_FACTORY_PARAMETERS;

  // Normes de pourcentages configurables
  const pctMaint = (factorySettings.primePourcentEconomieMaintenance ?? 30) / 100;
  const pctMat = (factorySettings.primePourcentValeurMatiereEconomisee ?? 20) / 100;
  const pctEau = (factorySettings.primePourcentEconomieEau ?? 25) / 100;
  const seuilRebutMax = factorySettings.seuilRougeRebut ?? 5.0;
  const seuilDispoMin = factorySettings.seuilDisponibiliteMachineMinPourcent ?? 90.0;

  // Période sélectionnée
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>('perf-semestre-2026-s1');
  const currentSemester = useMemo(() => {
    return semesters.find(s => s.id === selectedSemesterId) || semesters[0];
  }, [semesters, selectedSemesterId]);

  // ── SIMULATEUR D'ÉCONOMIES D'ÉQUIPES & PRIMES EN TEMPS RÉEL ──
  const [simProdMensuelle, setSimProdMensuelle] = useState(363333);
  const [simRebutPct, setSimRebutPct] = useState(3.2);
  const [simRendement, setSimRendement] = useState(36.4);
  const [simDispoPct, setSimDispoPct] = useState(94.5);
  const [simDepensesMaint6M, setSimDepensesMaint6M] = useState(820000);
  const [simFacturesEau6M, setSimFacturesEau6M] = useState(890000);
  const [simArretsMajeurs, setSimArretsMajeurs] = useState(0);

  // Calculs contractuels
  const budgetMaintRef = 1200000; // 200 000 x 6
  const budgetEauRef = 1080000;   // 180 000 x 6
  const prixPapierKg = factorySettings.prixAchatPapierKg || 250; // FCFA/kg

  // Économie Maintenance (clé configurable en paramètres usine)
  const ecoMaintNette = Math.max(0, budgetMaintRef - simDepensesMaint6M);
  const primeMaintenance = simArretsMajeurs === 0 ? Math.round(ecoMaintNette * pctMaint) : 0;

  // Prime Productivité (par tranche pleine de 10 000 alvéoles au-delà de 353 600)
  const excedentAlveolesMensuel = Math.max(0, simProdMensuelle - 353600);
  const tranches10k = Math.floor(excedentAlveolesMensuel / 10000);
  const primeProductivite = simRebutPct <= seuilRebutMax ? tranches10k * 15000 * 6 : 0; // Ex: 15 000 FCFA / tranche / mois

  // Prime Rendement Matière (clé configurable en paramètres usine si >= 36 alv/kg)
  const kgPapierNecessairesRef = (simProdMensuelle * 6) / 35;
  const kgPapierReels = (simProdMensuelle * 6) / Math.max(1, simRendement);
  const kgEconomises = Math.max(0, kgPapierNecessairesRef - kgPapierReels);
  const valeurMatiereEcoFCFA = kgEconomises * prixPapierKg;
  const primeRendement = simRendement >= 36 ? Math.round(valeurMatiereEcoFCFA * pctMat) : 0;

  // Prime Eau (clé configurable en paramètres usine si volume >= cible et qualité OK)
  const ecoEauNette = Math.max(0, budgetEauRef - simFacturesEau6M);
  const primeEau = (simProdMensuelle >= 353600 && simRebutPct <= seuilRebutMax) ? Math.round(ecoEauNette * pctEau) : 0;

  // Conditions d'exclusion contractuelles (Article 9)
  const exclusions = useMemo(() => {
    const list: string[] = [];
    if (simRebutPct > seuilRebutMax) list.push(`Taux de rebut > ${seuilRebutMax} % (qualité dégradée)`);
    if (simDispoPct < seuilDispoMin) list.push(`Disponibilité machine < ${seuilDispoMin} %`);
    if (simArretsMajeurs > 0) list.push('Arrêt machine majeur imputable à un défaut d’entretien');
    if (simProdMensuelle < 353600) list.push('Production moyenne < 353 600 alvéoles / mois');
    return list;
  }, [simRebutPct, simDispoPct, simArretsMajeurs, simProdMensuelle, seuilRebutMax, seuilDispoMin]);

  const primeEligible = exclusions.length === 0;
  const totalPrimesEquipe = primeEligible ? (primeMaintenance + primeProductivite + primeRendement + primeEau) : 0;

  return (
    <div className="space-y-6 animate-fadeIn">

      {/* ── BANNIÈRE STRATÉGIE CONTRACTUELLE DE PERFORMANCE ── */}
      <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-indigo-950 p-6 rounded-3xl text-white shadow-lg border border-amber-400/30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="px-3 py-1 rounded-full text-xs font-black bg-slate-950 text-amber-300 uppercase tracking-wider inline-block">
              Accord & Stratégie Contractuelle à Valeur Opposable
            </span>
            <h2 className="text-xl font-black text-white mt-2">
              Mécanisme de Primes & Contrôle de Performance Opérationnelle
            </h2>
            <p className="text-xs text-amber-100 mt-1 max-w-2xl leading-relaxed">
              Les primes de performance <strong>ne sont ni automatiques ni mensuelles</strong>. Elles sont calculées sur une 
              base <strong>semestrielle (6 mois civils consécutifs)</strong> et indexées directement sur les 
              <strong> économies réelles, mesurables et vérifiées</strong> réalisées par les équipes de production.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/20 flex items-center gap-1.5 transition-all"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimer l'Annexe Contractuelle</span>
            </button>
          </div>
        </div>

        {/* ── LES 7 PRINCIPES ET SEUILS INTANGIBLES ── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-5 pt-4 border-t border-amber-400/30 text-xs">
          <div className="bg-slate-950/40 p-3 rounded-2xl border border-white/10">
            <span className="text-[10px] text-amber-300 uppercase font-bold block">Production Mensuelle</span>
            <strong className="text-sm font-black text-white block mt-0.5">353 600 alv</strong>
            <span className="text-[10px] text-slate-300">13 600 alv / jour</span>
          </div>
          <div className="bg-slate-950/40 p-3 rounded-2xl border border-white/10">
            <span className="text-[10px] text-amber-300 uppercase font-bold block">Rendement Matière</span>
            <strong className="text-sm font-black text-white block mt-0.5">35 alv / kg</strong>
            <span className="text-[10px] text-slate-300">Prime si ≥ 36 alv/kg</span>
          </div>
          <div className="bg-slate-950/40 p-3 rounded-2xl border border-white/10">
            <span className="text-[10px] text-amber-300 uppercase font-bold block">Budget Eau Réf.</span>
            <strong className="text-sm font-black text-white block mt-0.5">180 000 FCFA/m</strong>
            <span className="text-[10px] text-slate-300">1 080 000 FCFA / sem.</span>
          </div>
          <div className="bg-slate-950/40 p-3 rounded-2xl border border-white/10">
            <span className="text-[10px] text-amber-300 uppercase font-bold block">Budget Maintenance</span>
            <strong className="text-sm font-black text-white block mt-0.5">200 000 FCFA/m</strong>
            <span className="text-[10px] text-slate-300">1 200 000 FCFA / sem.</span>
          </div>
          <div className="bg-slate-950/40 p-3 rounded-2xl border border-white/10">
            <span className="text-[10px] text-amber-300 uppercase font-bold block">Taux de Rebut</span>
            <strong className="text-sm font-black text-white block mt-0.5">≤ {seuilRebutMax} %</strong>
            <span className="text-[10px] text-slate-300">Critère éliminatoire</span>
          </div>
          <div className="bg-slate-950/40 p-3 rounded-2xl border border-white/10">
            <span className="text-[10px] text-amber-300 uppercase font-bold block">Disponibilité Machine</span>
            <strong className="text-sm font-black text-white block mt-0.5">≥ {seuilDispoMin} %</strong>
            <span className="text-[10px] text-slate-300">Outil préservé</span>
          </div>
        </div>
      </div>

      {/* ── LES 4 PRIMES CONTRACTUELLES ÉLIGIBLES ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Prime 1 : Maintenance */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                Axe 1 • {Math.round(pctMaint * 100)}% Économie
              </span>
              <span className="text-xs font-black text-slate-400">Budget 1,2M</span>
            </div>
            <h3 className="text-sm font-black text-slate-900 mt-2">
              Prime Maintenance Préventive
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              <strong>{Math.round(pctMaint * 100)} % de l'économie nette</strong> (Budget semestriel 1 200 000 FCFA – Dépenses réelles).
              Condition impérative : <strong>Zéro arrêt machine majeur</strong> imputable à un défaut d'entretien.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 text-xs">
            <span className="text-slate-400 text-[10px] block">Clause de reprise :</span>
            <span className="text-rose-700 font-bold text-[11px]">Toute panne liée à une fausse économie annule la prime.</span>
          </div>
        </div>

        {/* Prime 2 : Productivité */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                Axe 2 • Barème Tranche
              </span>
              <span className="text-xs font-black text-slate-400">Seuil 353k</span>
            </div>
            <h3 className="text-sm font-black text-slate-900 mt-2">
              Prime de Productivité Extra-Cible
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Déclenchée si la production moyenne sur 6 mois dépasse <strong>353 600 alvéoles/mois</strong> avec un taux de rebut <strong>≤ {seuilRebutMax} %</strong>.
              Calculée par <strong>tranche pleine de 10 000 alvéoles nettes</strong> excédentaires.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 text-xs">
            <span className="text-slate-400 text-[10px] block">Condition stricte :</span>
            <span className="text-emerald-700 font-bold text-[11px]">Rebuts toujours maîtrisés sous {seuilRebutMax}%.</span>
          </div>
        </div>

        {/* Prime 3 : Rendement Matière */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                Axe 3 • {Math.round(pctMat * 100)}% Matière
              </span>
              <span className="text-xs font-black text-slate-400">Seuil 36 alv/kg</span>
            </div>
            <h3 className="text-sm font-black text-slate-900 mt-2">
              Prime Rendement Matière Première
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Déclenchée à partir d'une moyenne semestrielle <strong>≥ 36 alvéoles / kg</strong> (référence 35).
              <strong>{Math.round(pctMat * 100)} % de la valeur économique</strong> du papier économisé est reversé à l'équipe.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 text-xs">
            <span className="text-slate-400 text-[10px] block">Effet incitatif :</span>
            <span className="text-amber-800 font-bold text-[11px]">Chaque kilo de papier préservé rapporte à l'équipe.</span>
          </div>
        </div>

        {/* Prime 4 : Discipline Eau */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                Axe 4 • {Math.round(pctEau * 100)}% Eau
              </span>
              <span className="text-xs font-black text-slate-400">Budget 1,08M</span>
            </div>
            <h3 className="text-sm font-black text-slate-900 mt-2">
              Prime Discipline Eau & Process
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Budget semestriel de référence : <strong>1 080 000 FCFA</strong> (180 000 FCFA x 6).
              <strong>{Math.round(pctEau * 100)} % des économies nettes</strong> constatées sont redistribuées sous condition de respect des volumes et de qualité.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 text-xs">
            <span className="text-slate-400 text-[10px] block">Boucle fermée :</span>
            <span className="text-blue-700 font-bold text-[11px]">Recyclage jusqu'à 5 cycles obligatoire.</span>
          </div>
        </div>

      </div>

      {/* ── SIMULATEUR INTERACTIF D'ÉCONOMIES & PRIMES DE L'ÉQUIPE ── */}
      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-slate-100 gap-3">
          <div>
            <span className="text-[11px] font-black uppercase tracking-wider text-indigo-600">
              Outil de Calcul & Simulation
            </span>
            <h3 className="text-lg font-black text-slate-900 mt-0.5 flex items-center gap-2">
              <Calculator className="w-5 h-5 text-indigo-600" />
              Simulateur Dynamique des Économies & Primes Redistribuées
            </h3>
            <p className="text-xs text-slate-500">
              Ajustez les curseurs pour constater l'impact des économies réelles sur le bonus de l'équipe de production.
            </p>
          </div>

          <div className="text-right">
            <span className="text-[10px] uppercase font-bold text-slate-500 block">Total Primes Équipe Estimé</span>
            <span className={`text-2xl font-black ${primeEligible ? 'text-emerald-700' : 'text-slate-400 line-through'}`}>
              {totalPrimesEquipe.toLocaleString()} FCFA
            </span>
          </div>
        </div>

        {/* Message d'exclusion le cas échéant */}
        {!primeEligible && (
          <div className="mt-4 p-4 rounded-2xl bg-rose-50 border border-rose-300 text-xs text-rose-950 flex items-start gap-2.5">
            <AlertOctagon className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <strong className="text-rose-900 font-black block">Clauses d'exclusion contractuelle activées (Article 9) :</strong>
              <p className="text-rose-800 mt-0.5">
                Aucune prime n'est due car les seuils intangibles suivants ne sont pas respectés :
              </p>
              <ul className="list-disc list-inside mt-1 font-bold text-rose-900">
                {exclusions.map((motif, i) => (
                  <li key={i}>{motif}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          
          {/* Curseur Production Mensuelle */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
            <div className="flex justify-between text-xs mb-1">
              <span className="font-bold text-slate-700">Production Mensuelle Moyenne</span>
              <strong className="text-slate-900 font-black">{simProdMensuelle.toLocaleString()} alv</strong>
            </div>
            <input
              type="range"
              min="300000"
              max="420000"
              step="5000"
              value={simProdMensuelle}
              onChange={e => setSimProdMensuelle(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-1">
              <span>Seuil 353 600</span>
              <span className="text-indigo-700 font-bold">Prime: {primeProductivite.toLocaleString()} FCFA</span>
            </div>
          </div>

          {/* Curseur Taux de Rebut */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
            <div className="flex justify-between text-xs mb-1">
              <span className="font-bold text-slate-700">Taux de Rebut Moyen</span>
              <strong className={`${simRebutPct <= 5 ? 'text-emerald-700' : 'text-rose-700'} font-black`}>
                {simRebutPct} %
              </strong>
            </div>
            <input
              type="range"
              min="1.0"
              max="10.0"
              step="0.1"
              value={simRebutPct}
              onChange={e => setSimRebutPct(Number(e.target.value))}
              className="w-full accent-emerald-600"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-1">
              <span>Max toléré: 5.0 %</span>
              <span className={simRebutPct <= 5 ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                {simRebutPct <= 5 ? 'Conforme' : 'Éliminatoire'}
              </span>
            </div>
          </div>

          {/* Curseur Rendement Matière */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
            <div className="flex justify-between text-xs mb-1">
              <span className="font-bold text-slate-700">Rendement Matière</span>
              <strong className={`${simRendement >= 36 ? 'text-amber-800' : 'text-slate-900'} font-black`}>
                {simRendement} alv/kg
              </strong>
            </div>
            <input
              type="range"
              min="30"
              max="40"
              step="0.2"
              value={simRendement}
              onChange={e => setSimRendement(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-1">
              <span>Déclencheur prime: ≥ 36</span>
              <span className="text-amber-700 font-bold">Prime: {primeRendement.toLocaleString()} FCFA</span>
            </div>
          </div>

          {/* Dépenses Réelles Maintenance (6 mois) */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
            <div className="flex justify-between text-xs mb-1">
              <span className="font-bold text-slate-700">Dépenses Réelles Maintenance (6M)</span>
              <strong className="text-slate-900 font-black">{simDepensesMaint6M.toLocaleString()} FCFA</strong>
            </div>
            <input
              type="range"
              min="400000"
              max="1500000"
              step="50000"
              value={simDepensesMaint6M}
              onChange={e => setSimDepensesMaint6M(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-1">
              <span>Budget: 1 200 000 FCFA</span>
              <span className="text-blue-700 font-bold">Prime (30%): {primeMaintenance.toLocaleString()} FCFA</span>
            </div>
          </div>

          {/* Factures Réelles Eau (6 mois) */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
            <div className="flex justify-between text-xs mb-1">
              <span className="font-bold text-slate-700">Factures Eau Réelles (6M)</span>
              <strong className="text-slate-900 font-black">{simFacturesEau6M.toLocaleString()} FCFA</strong>
            </div>
            <input
              type="range"
              min="400000"
              max="1300000"
              step="20000"
              value={simFacturesEau6M}
              onChange={e => setSimFacturesEau6M(Number(e.target.value))}
              className="w-full accent-cyan-600"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-1">
              <span>Budget: 1 080 000 FCFA</span>
              <span className="text-cyan-700 font-bold">Prime (25%): {primeEau.toLocaleString()} FCFA</span>
            </div>
          </div>

          {/* Arrêts Machine Majeurs */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
            <div className="flex justify-between text-xs mb-1">
              <span className="font-bold text-slate-700">Pannes Majeures Imputables Entretien</span>
              <strong className={`${simArretsMajeurs === 0 ? 'text-emerald-700' : 'text-rose-700'} font-black`}>
                {simArretsMajeurs} incident{simArretsMajeurs > 1 ? 's' : ''}
              </strong>
            </div>
            <div className="flex gap-2 mt-2">
              <button
                type="button"
                onClick={() => setSimArretsMajeurs(0)}
                className={`flex-1 py-1.5 text-xs font-black rounded-xl transition-all ${
                  simArretsMajeurs === 0 ? 'bg-emerald-600 text-white' : 'bg-white border text-slate-700'
                }`}
              >
                0 Panne (Éligible)
              </button>
              <button
                type="button"
                onClick={() => setSimArretsMajeurs(1)}
                className={`flex-1 py-1.5 text-xs font-black rounded-xl transition-all ${
                  simArretsMajeurs > 0 ? 'bg-rose-600 text-white' : 'bg-white border text-slate-700'
                }`}
              >
                ≥ 1 Panne (Annulation)
              </button>
            </div>
          </div>

        </div>

        {/* Détail récapitulatif des 4 primes calculées */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-100 text-xs">
          <div className="p-3 bg-indigo-50/70 rounded-2xl border border-indigo-200">
            <span className="text-[10px] uppercase font-bold text-indigo-900 block">Prime Maintenance (30%)</span>
            <strong className="text-base font-black text-indigo-950 mt-1 block">
              {primeEligible ? primeMaintenance.toLocaleString() : 0} FCFA
            </strong>
            <span className="text-[10px] text-indigo-700">Sur {ecoMaintNette.toLocaleString()} FCFA d'éco.</span>
          </div>

          <div className="p-3 bg-emerald-50/70 rounded-2xl border border-emerald-200">
            <span className="text-[10px] uppercase font-bold text-emerald-900 block">Prime Productivité</span>
            <strong className="text-base font-black text-emerald-950 mt-1 block">
              {primeEligible ? primeProductivite.toLocaleString() : 0} FCFA
            </strong>
            <span className="text-[10px] text-emerald-700">{tranches10k} tranche(s) de 10k alv</span>
          </div>

          <div className="p-3 bg-amber-50/70 rounded-2xl border border-amber-200">
            <span className="text-[10px] uppercase font-bold text-amber-900 block">Prime Rendement (20%)</span>
            <strong className="text-base font-black text-amber-950 mt-1 block">
              {primeEligible ? primeRendement.toLocaleString() : 0} FCFA
            </strong>
            <span className="text-[10px] text-amber-700">{Math.round(kgEconomises).toLocaleString()} kg préservés</span>
          </div>

          <div className="p-3 bg-blue-50/70 rounded-2xl border border-blue-200">
            <span className="text-[10px] uppercase font-bold text-blue-900 block">Prime Eau (25%)</span>
            <strong className="text-base font-black text-blue-950 mt-1 block">
              {primeEligible ? primeEau.toLocaleString() : 0} FCFA
            </strong>
            <span className="text-[10px] text-blue-700">Sur {ecoEauNette.toLocaleString()} FCFA d'éco.</span>
          </div>
        </div>
      </div>

      {/* ── HISTORIQUE DES SEMESTRES CONTRACTUELS ── */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <FileCheck className="w-5 h-5 text-indigo-600" />
            <h3 className="text-sm font-black text-slate-900">
              Registres des Semestres Contractuels & Primes Validées ({semesters.length})
            </h3>
          </div>
          <span className="text-xs text-slate-500 font-bold">Fenêtres Jan-Juin & Juil-Déc</span>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {semesters.map(s => (
            <div key={s.id} className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-sm font-black text-slate-900">{s.periodeLabel}</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                    s.statutValidation === 'APPROUVE_ASSOCIES' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {s.statutValidation === 'APPROUVE_ASSOCIES' ? 'APPROUVÉ ASSOCIÉS' : 'EN COURS DE CONSOLIDATION'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
                  <div>
                    <span className="text-slate-500 text-[11px] block">Production Réalisée :</span>
                    <strong className="text-slate-900">{s.totalAlveolesProduites.toLocaleString()} alv</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[11px] block">Rendement Moyen :</span>
                    <strong className="text-slate-900">{s.rendementMatiereMoyen} alv/kg</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[11px] block">Éco. Maintenance :</span>
                    <strong className="text-emerald-700">+{s.economieMaintenanceNetteFCFA.toLocaleString()} FCFA</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[11px] block">Éco. Eau :</span>
                    <strong className="text-emerald-700">+{s.economieEauNetteFCFA.toLocaleString()} FCFA</strong>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold block">Primes Totales Validées</span>
                  <strong className="text-lg font-black text-indigo-900">{s.totalPrimesDistribueesFCFA.toLocaleString()} FCFA</strong>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-white text-slate-700 border border-slate-200 font-bold text-xs hover:bg-slate-100"
                >
                  Rapport PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
};

