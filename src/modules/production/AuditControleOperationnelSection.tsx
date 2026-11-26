import React, { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { 
  ShieldCheck, AlertTriangle, CheckCircle2, FileText, 
  BarChart3, Activity, Wrench, Droplets, Zap, Check, AlertOctagon,
  Calendar, Clock, Award, Printer, ArrowUpRight, ArrowDownRight
} from 'lucide-react';
import { exportAuditRegisterPdf } from '../../services/pdfExport';

export const AuditControleOperationnelSection: React.FC<{ hideFinancials?: boolean }> = ({ hideFinancials = false }) => {
  const shifts = useLiveQuery(() => db.productionShifts.orderBy('date').reverse().limit(30).toArray()) || [];
  const incidents = useLiveQuery(() => db.machineIncidents.orderBy('date').reverse().toArray()) || [];
  const auditLogs = useLiveQuery(() => db.auditLogs.orderBy('timestamp').reverse().limit(50).toArray()) || [];

  type ToolType = 'TQP' | 'RMR' | 'RMI' | 'TEE' | 'TPMC' | 'CAS' | 'TPP';
  const [activeTool, setActiveTool] = useState<ToolType>('TQP');

  // Métriques consolidées du jour ou du dernier shift
  const dernierShift = shifts[0];
  const heuresTravaillees = dernierShift?.heuresPlanifiees || 8;
  const cadenceReelle = dernierShift?.cadenceHoraireReelle || 1720;
  const productionTotale = dernierShift?.quantiteTotaleFabriquee || dernierShift?.alvéolesConformes || 13800;
  const tauxRebut = dernierShift?.rebutsPourcentage || 2.5;
  const arretsHeures = dernierShift?.heuresArret || 0.2;
  const papierKg = dernierShift?.papierCartonConsommeKg || 390;
  const rendementReel = papierKg > 0 ? Number((productionTotale / papierKg).toFixed(1)) : 35.4;

  // Règle d'or : si 2 indicateurs hors seuil = incident à expliquer
  const anomaliesTQP = useMemo(() => {
    const list: string[] = [];
    if (cadenceReelle < 1700) list.push('Cadence < 1 700 alv/h');
    if (productionTotale < 13600) list.push('Production < 13 600 alvéoles');
    if (tauxRebut > 5) list.push('Taux de rebut > 5 %');
    if (arretsHeures > 0.5) list.push('Arrêts non planifiés > 0,5 h');
    return list;
  }, [cadenceReelle, productionTotale, tauxRebut, arretsHeures]);

  const regleDorDeclenchee = anomaliesTQP.length >= 2;

  // Analyse RMI : Même panne > 2 fois = alerte rouge
  const pannesFrequentes = useMemo(() => {
    const counts: Record<string, number> = {};
    incidents.forEach(inc => {
      const cle = `${inc.equipementConcerne} - ${inc.natureIncident}`;
      counts[cle] = (counts[cle] || 0) + 1;
    });
    return Object.entries(counts).filter(([_, count]) => count >= 2);
  }, [incidents]);

  return (
    <div className="space-y-6 animate-fadeIn">

      {/* ── BANNIÈRE DES 7 OUTILS DU SYSTÈME D'AUDIT & CONTRÔLE OPÉRATIONNEL ── */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 rounded-3xl text-white shadow-md border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-400 block">
              Système d’Audit & de Contrôle Opérationnel Usine
            </span>
            <h2 className="text-xl font-black text-white mt-1">
              Les 7 Outils de Contrôle & Diagnostic Industriel
            </h2>
            <p className="text-xs text-slate-300 mt-1 max-w-2xl">
              Tableaux quotidiens, registres matière/rendement, alertes pannes répétées et audits semestriels contractuels.
            </p>
          </div>

          <button
            type="button"
            onClick={() => exportAuditRegisterPdf(auditLogs, 'Bilan Audit & Contrôle Opérationnel Usine', '#4f46e5')}
            className="px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/20 flex items-center gap-1.5 transition-all shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimer le Bilan d'Audit</span>
          </button>
        </div>

        {/* ── SÉLECTEUR DES 7 OUTILS ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 mt-5 pt-4 border-t border-slate-800">
          {[
            { id: 'TQP', label: 'Outil 1 : TQP', sub: 'Quotidien Production', badge: regleDorDeclenchee ? 'ALERTE' : 'OK' },
            { id: 'RMR', label: 'Outil 2 : RMR', sub: 'Matière & Rendement', badge: `${rendementReel} alv/kg` },
            { id: 'RMI', label: 'Outil 3 : RMI', sub: 'Maintenance & Incidents', badge: pannesFrequentes.length > 0 ? 'CRITIQUE' : 'STABLE' },
            ...(!hideFinancials ? [{ id: 'TEE', label: 'Outil 4 : TEE', sub: 'Énergie & Eau', badge: 'DIRECTION' }] : []),
            { id: 'TPMC', label: 'Outil 5 : TPMC', sub: 'Performance Mensuelle', badge: 'DIRECTION' },
            { id: 'CAS', label: 'Outil 6 : CAS', sub: 'Checklist Semestrielle', badge: 'PRÉALABLE' },
            ...(!hideFinancials ? [{ id: 'TPP', label: 'Outil 7 : TPP', sub: 'Prime & Performance', badge: 'ÉCONOMIES' }] : []),
          ].map(tool => {
            const isSelected = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool.id as ToolType)}
                className={`p-2.5 rounded-2xl text-left transition-all border flex flex-col justify-between ${
                  isSelected
                    ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md font-black'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase font-black">{tool.label}</span>
                  <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                    tool.badge === 'ALERTE' || tool.badge === 'CRITIQUE'
                      ? 'bg-rose-600 text-white'
                      : isSelected ? 'bg-slate-950 text-amber-300' : 'bg-white/10 text-slate-300'
                  }`}>
                    {tool.badge}
                  </span>
                </div>
                <span className="text-[11px] truncate mt-1 opacity-90 block">{tool.sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          OUTIL N°1 – TABLEAU DE BORD QUOTIDIEN DE PRODUCTION (TQP)
          ══════════════════════════════════════════════════════════════════════ */}
      {activeTool === 'TQP' && (
        <div className="space-y-4">
          
          {regleDorDeclenchee && (
            <div className="bg-rose-50 border border-rose-300 p-4 rounded-3xl text-rose-950 flex items-start gap-3">
              <AlertOctagon className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <strong className="text-sm font-black block text-rose-900">
                  ⚠️ Règle d'or déclenchée : 2 indicateurs ou plus sont hors seuil de tolérance !
                </strong>
                <p className="text-xs text-rose-700 mt-0.5">
                  Anomalies relevées : {anomaliesTQP.join(' • ')}.
                  Un rapport d'incident signé du Chef d'atelier et de l'opérateur principal est obligatoire avant la clôture du shift.
                </p>
              </div>
            </div>
          )}

          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-indigo-600">
                  Responsable : Chef d'Atelier • Périodicité : Quotidienne
                </span>
                <h3 className="text-base font-black text-slate-900 mt-0.5">
                  Outil N°1 – Tableau de Bord Quotidien de Production (TQP)
                </h3>
                <p className="text-xs text-slate-500">Objectif : Savoir chaque jour si l’outil industriel est dans sa zone normale.</p>
              </div>
              <span className="text-xs font-bold text-slate-500">Format : 1 page / jour</span>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-[11px] font-bold">
                    <th className="py-2.5 px-3">Indicateur</th>
                    <th className="py-2.5 px-3 text-center">Référence Contractuelle</th>
                    <th className="py-2.5 px-3 text-center">Réalisé Terrain</th>
                    <th className="py-2.5 px-3 text-center">Écart Mesuré</th>
                    <th className="py-2.5 px-3 text-right">Statut Qualité</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-3 px-3 font-bold text-slate-800">Heures travaillées</td>
                    <td className="py-3 px-3 text-center font-bold text-slate-600">8 h</td>
                    <td className="py-3 px-3 text-center font-black text-slate-900">{heuresTravaillees} h</td>
                    <td className="py-3 px-3 text-center font-medium text-slate-500">{heuresTravaillees - 8} h</td>
                    <td className="py-3 px-3 text-right">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">OK</span>
                    </td>
                  </tr>

                  <tr>
                    <td className="py-3 px-3 font-bold text-slate-800">Cadence moyenne horaire</td>
                    <td className="py-3 px-3 text-center font-bold text-slate-600">1 700 alv/h</td>
                    <td className="py-3 px-3 text-center font-black text-slate-900">{cadenceReelle.toLocaleString()} alv/h</td>
                    <td className="py-3 px-3 text-center font-medium text-emerald-700">+{cadenceReelle - 1700}</td>
                    <td className="py-3 px-3 text-right">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                        cadenceReelle >= 1700 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {cadenceReelle >= 1700 ? 'OK' : 'HORS SEUIL'}
                      </span>
                    </td>
                  </tr>

                  <tr>
                    <td className="py-3 px-3 font-bold text-slate-800">Production totale journalière</td>
                    <td className="py-3 px-3 text-center font-bold text-slate-600">13 600 alvéoles</td>
                    <td className="py-3 px-3 text-center font-black text-slate-900">{productionTotale.toLocaleString()} alvéoles</td>
                    <td className="py-3 px-3 text-center font-medium text-emerald-700">+{productionTotale - 13600}</td>
                    <td className="py-3 px-3 text-right">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                        productionTotale >= 13600 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {productionTotale >= 13600 ? 'OK' : 'HORS SEUIL'}
                      </span>
                    </td>
                  </tr>

                  <tr>
                    <td className="py-3 px-3 font-bold text-slate-800">Taux de rebut (%)</td>
                    <td className="py-3 px-3 text-center font-bold text-slate-600">≤ 5 %</td>
                    <td className="py-3 px-3 text-center font-black text-slate-900">{tauxRebut} %</td>
                    <td className="py-3 px-3 text-center font-medium text-emerald-700">{(tauxRebut - 5).toFixed(1)} %</td>
                    <td className="py-3 px-3 text-right">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                        tauxRebut <= 5 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {tauxRebut <= 5 ? 'OK' : 'REBUT EXCESSIF'}
                      </span>
                    </td>
                  </tr>

                  <tr>
                    <td className="py-3 px-3 font-bold text-slate-800">Arrêts non planifiés (h)</td>
                    <td className="py-3 px-3 text-center font-bold text-slate-600">≤ 0,5 h</td>
                    <td className="py-3 px-3 text-center font-black text-slate-900">{arretsHeures} h</td>
                    <td className="py-3 px-3 text-center font-medium text-emerald-700">{(arretsHeures - 0.5).toFixed(1)} h</td>
                    <td className="py-3 px-3 text-right">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                        arretsHeures <= 0.5 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {arretsHeures <= 0.5 ? 'OK' : 'ARRÊT MAJEUR'}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Cartouche signatures obligatoires */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6 p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Opérateur Principal</span>
                <strong className="text-slate-900 block mt-0.5">Cheikh Ndiaye (Opérateur Shuliy)</strong>
                <span className="font-mono text-[11px] text-emerald-700 mt-1 block">Visa : C. Ndiaye [Signé]</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Chef d'Atelier / Quart</span>
                <strong className="text-slate-900 block mt-0.5">Amadou Bâ (Responsable de Production)</strong>
                <span className="font-mono text-[11px] text-indigo-700 mt-1 block">Visa : A. BÂ [Validé & Conforme]</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          OUTIL N°2 – REGISTRE MATIÈRE & RENDEMENT (RMR)
          ══════════════════════════════════════════════════════════════════════ */}
      {activeTool === 'RMR' && (
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
                Responsable : Opérateur Pulping • Périodicité : Quotidienne + Consolidation
              </span>
              <h3 className="text-base font-black text-slate-900 mt-0.5">
                Outil N°2 – Registre Matière & Rendement (RMR)
              </h3>
              <p className="text-xs text-slate-500">Le nerf de la guerre : <strong>≥ 35 alvéoles / kg</strong> papier recyclé.</p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-800 text-right">
              <span className="text-[10px] uppercase font-bold block">Rendement Actuel</span>
              <strong className="text-xl font-black">{rendementReel} alv/kg</strong>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 bg-white rounded-xl border border-slate-200">
              <span className="text-slate-500 text-[11px] block">&lt; 35 alv/kg</span>
              <strong className="text-rose-700 font-black block mt-0.5">Gaspillage ou Défaut Process</strong>
              <p className="text-[10px] text-slate-400 mt-1">Alerte immédiate, révision du dosage pulpeur.</p>
            </div>
            <div className="p-3 bg-white rounded-xl border border-emerald-200">
              <span className="text-slate-500 text-[11px] block">35 alv/kg</span>
              <strong className="text-emerald-700 font-black block mt-0.5">Seuil Nominal Contractuel</strong>
              <p className="text-[10px] text-slate-400 mt-1">Conforme à la rentabilité modèle investisseurs.</p>
            </div>
            <div className="p-3 bg-emerald-500 text-slate-950 rounded-xl">
              <span className="text-slate-950/70 text-[11px] block font-bold">≥ 36 alv/kg</span>
              <strong className="text-slate-950 font-black block mt-0.5">Performance Exceptionnelle</strong>
              <p className="text-[10px] text-slate-900 font-medium mt-1">Déclenchement prime matière : 20% redistribués !</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] font-bold">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Papier Utilisé (kg)</th>
                  <th className="py-2.5 px-3">Alvéoles Produites</th>
                  <th className="py-2.5 px-3 text-center">Rendement Réel</th>
                  <th className="py-2.5 px-3 text-center">Seuil Réf.</th>
                  <th className="py-2.5 px-3 text-right">Statut & Éligibilité Prime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shifts.map(s => {
                  const kg = s.papierCartonConsommeKg || 390;
                  const total = s.quantiteTotaleFabriquee || s.alvéolesConformes || 13800;
                  const r = kg > 0 ? Number((total / kg).toFixed(1)) : 35;
                  const isBonus = r >= 36;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 font-bold text-slate-900">{s.date}</td>
                      <td className="py-2.5 px-3 text-slate-700 font-mono font-bold">{kg} kg</td>
                      <td className="py-2.5 px-3 text-slate-700 font-mono font-bold">{total.toLocaleString()} alv</td>
                      <td className="py-2.5 px-3 text-center font-black text-slate-900">{r} alv/kg</td>
                      <td className="py-2.5 px-3 text-center font-bold text-slate-500">≥ 35</td>
                      <td className="py-2.5 px-3 text-right">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                          isBonus ? 'bg-amber-400 text-slate-950' : r >= 35 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {isBonus ? '⭐ PRIME 20%' : r >= 35 ? 'CONFORME' : 'ALERTE GASPILLAGE'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          OUTIL N°3 – REGISTRE MAINTENANCE & INCIDENTS (RMI)
          ══════════════════════════════════════════════════════════════════════ */}
      {activeTool === 'RMI' && (
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-rose-600">
                Responsable : Chef d'Atelier • Périodicité : À chaque événement
              </span>
              <h3 className="text-base font-black text-slate-900 mt-0.5">
                Outil N°3 – Registre Maintenance & Incidents (RMI)
              </h3>
              <p className="text-xs text-slate-500">Objectif : Éviter les pannes récurrentes et prouver la maintenance préventive.</p>
            </div>
            <span className="text-xs font-bold text-slate-500">{incidents.length} interventions</span>
          </div>

          {pannesFrequentes.length > 0 && (
            <div className="p-4 bg-rose-50 border border-rose-300 rounded-2xl text-xs text-rose-950 flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <strong className="font-black text-rose-900">Lecture stratégique – Alerte Rouge RMI :</strong> Même panne &gt; 2 fois détectée !
                <ul className="list-disc list-inside mt-1 space-y-0.5 text-rose-800">
                  {pannesFrequentes.map(([cle, cnt]) => (
                    <li key={cle}><strong>{cle}</strong> : survenu {cnt} fois. Intervention de maintenance préventive approfondie requise.</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] font-bold">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Machine</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3 text-center">Durée Arrêt</th>
                  <th className="py-2.5 px-3">Action Corrective</th>
                  <th className="py-2.5 px-3 text-right">Responsable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incidents.map(inc => (
                  <tr key={inc.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">{inc.date}</td>
                    <td className="py-2.5 px-3 font-bold text-slate-800">{inc.equipementConcerne}</td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                        inc.natureIncident === 'COUPURE_ELECTRIQUE' || inc.natureIncident === 'PANNE_MECANIQUE'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}>
                        {inc.natureIncident}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 max-w-xs">{inc.causeIdentifiee || '—'}</td>
                    <td className="py-2.5 px-3 text-center font-bold text-slate-900">{inc.dureeArretMinutes} min</td>
                    <td className="py-2.5 px-3 text-slate-600">{inc.mesuresPrises || '—'}</td>
                    <td className="py-2.5 px-3 text-right font-medium text-slate-800">{inc.responsableResolution || 'Chef d\'équipe'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          OUTIL N°4 – TABLEAU ÉNERGIE & EAU (TEE)
          ══════════════════════════════════════════════════════════════════════ */}
      {activeTool === 'TEE' && (
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-blue-600">
                Responsable : Direction / Admin • Périodicité : Mensuelle
              </span>
              <h3 className="text-base font-black text-slate-900 mt-0.5">
                Outil N°4 – Tableau Énergie & Eau (TEE)
              </h3>
              <p className="text-xs text-slate-500">Surveillance des dérives invisibles : Référence Eau = <strong>180 000 FCFA / mois</strong>.</p>
            </div>
            <div className="p-3 rounded-2xl bg-blue-50 text-blue-900 text-right">
              <span className="text-[10px] uppercase font-bold block">Budget Réf. Eau</span>
              <strong className="text-xl font-black">180 000 FCFA/m</strong>
            </div>
          </div>

          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs">
            <strong>Règle de diagnostic :</strong>
            <p className="text-slate-600 mt-0.5">
              Une hausse des factures d'eau ou électricité sans augmentation proportionnelle de la production d'alvéoles signale une 
              <strong> fuite d'eau dans la boucle fermée</strong> ou un gaspillage énergétique.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] font-bold">
                  <th className="py-2.5 px-3">Mois</th>
                  <th className="py-2.5 px-3 text-center">Production (alv)</th>
                  <th className="py-2.5 px-3 text-center">Électricité Senelec + Groupe</th>
                  <th className="py-2.5 px-3 text-center">Facture Eau Réelle</th>
                  <th className="py-2.5 px-3 text-center">Référence Eau</th>
                  <th className="py-2.5 px-3 text-center">Économie Nette</th>
                  <th className="py-2.5 px-3 text-right">Prime Eau 25%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  { mois: 'Octobre 2026', prod: 358000, elec: 320000, eau: 148000, ref: 180000 },
                  { mois: 'Septembre 2026', prod: 355000, elec: 315000, eau: 152000, ref: 180000 },
                  { mois: 'Août 2026', prod: 352000, elec: 310000, eau: 158000, ref: 180000 },
                  { mois: 'Juillet 2026', prod: 360000, elec: 330000, eau: 145000, ref: 180000 },
                ].map((row, idx) => {
                  const eco = row.ref - row.eau;
                  const prime = Math.round(eco * 0.25);
                  return (
                    <tr key={idx} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3 font-bold text-slate-900">{row.mois}</td>
                      <td className="py-3 px-3 text-center font-bold text-slate-700">{row.prod.toLocaleString()}</td>
                      <td className="py-3 px-3 text-center text-slate-700 font-mono">{row.elec.toLocaleString()} FCFA</td>
                      <td className="py-3 px-3 text-center font-black text-slate-900 font-mono">{row.eau.toLocaleString()} FCFA</td>
                      <td className="py-3 px-3 text-center font-medium text-slate-500 font-mono">{row.ref.toLocaleString()} FCFA</td>
                      <td className="py-3 px-3 text-center font-black text-emerald-700 font-mono">+{eco.toLocaleString()} FCFA</td>
                      <td className="py-3 px-3 text-right font-black text-indigo-900 font-mono">+{prime.toLocaleString()} FCFA</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          OUTIL N°5 – TABLEAU DE PERFORMANCE MENSUEL CONSOLIDÉ (TPMC)
          ══════════════════════════════════════════════════════════════════════ */}
      {activeTool === 'TPMC' && (
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-indigo-600">
                Responsable : Direction • Destinataires : Associés / Investisseurs
              </span>
              <h3 className="text-base font-black text-slate-900 mt-0.5">
                Outil N°5 – Tableau de Performance Mensuel Consolidé (TPMC)
              </h3>
              <p className="text-xs text-slate-500">Format synthèse 1 page : photo claire sans jargon avec feux de signalisation.</p>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-black bg-emerald-100 text-emerald-800">
              SYNTHÈSE EXÉCUTIVE
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Production Mensuelle</span>
              <strong className="text-lg font-black text-slate-900 block mt-1">363 333 alv</strong>
              <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-bold mt-1">
                <Check className="w-3.5 h-3.5" /> Seuil ≥ 353 600
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Taux de Rebut</span>
              <strong className="text-lg font-black text-slate-900 block mt-1">3.2 %</strong>
              <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-bold mt-1">
                <Check className="w-3.5 h-3.5" /> Seuil ≤ 5 %
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Rendement Matière</span>
              <strong className="text-lg font-black text-slate-900 block mt-1">36.4 alv/kg</strong>
              <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-bold mt-1">
                <Check className="w-3.5 h-3.5" /> Seuil ≥ 35 alv/kg
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">OPEX Réel vs Budget</span>
              <strong className="text-lg font-black text-emerald-700 block mt-1">- 14 %</strong>
              <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-bold mt-1">
                <Check className="w-3.5 h-3.5" /> Économies nettes
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Disponibilité Machine</span>
              <strong className="text-lg font-black text-slate-900 block mt-1">94.5 %</strong>
              <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-bold mt-1">
                <Check className="w-3.5 h-3.5" /> Seuil ≥ 90 %
              </div>
            </div>
          </div>

          <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-center justify-between text-xs">
            <span className="text-emerald-900 font-bold">Code couleur officiel usine :</span>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1 text-emerald-800 font-black"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> Vert : OK</span>
              <span className="flex items-center gap-1 text-amber-800 font-black"><AlertTriangle className="w-4 h-4 text-amber-600" /> Orange : Vigilance</span>
              <span className="flex items-center gap-1 text-rose-800 font-black"><AlertOctagon className="w-4 h-4 text-rose-600" /> Rouge : Action Immédiate</span>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          OUTIL N°6 – CHECKLIST AUDIT SEMESTRIEL (CAS)
          ══════════════════════════════════════════════════════════════════════ */}
      {activeTool === 'CAS' && (
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-purple-600">
                Responsable : Cabinet / Associés • Périodicité : Tous les 6 mois
              </span>
              <h3 className="text-base font-black text-slate-900 mt-0.5">
                Outil N°6 – Checklist Audit Semestriel (CAS)
              </h3>
              <p className="text-xs text-slate-500">Objectif : Valider les primes, la gouvernance et la discipline industrielle.</p>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-black bg-purple-100 text-purple-900">
              AUDIT OBLIGATOIRE
            </span>
          </div>

          <div className="p-4 bg-purple-50 rounded-2xl border border-purple-200 text-xs text-purple-950">
            <strong>Règle contractuelle stricte :</strong> Sans cette checklist validée et signée par le cabinet ou la commission interne des associés, <strong>aucune prime ne peut être versée</strong>.
          </div>

          <div className="space-y-2.5">
            {[
              { id: 'cas1', label: 'Registres production complets, signés quotidiennement par l’opérateur et le chef d’atelier' },
              { id: 'cas2', label: 'Rendement matière semestriel conforme (moyenne ≥ 35 alv/kg sans dégradation qualité)' },
              { id: 'cas3', label: 'Maintenance préventive rigoureusement documentée (aucun arrêt machine imputable au manque d’entretien)' },
              { id: 'cas4', label: 'Factures d’eau et d’électricité cohérentes avec les relevés physiques de compteurs' },
              { id: 'cas5', label: 'Aucune panne ou incident masqué dans les déclarations d’exploitation' },
              { id: 'cas6', label: 'Résultat brut d’exploitation semestriel strictement positif et trésorerie saine' },
            ].map((item, idx) => (
              <div key={item.id} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 font-black flex items-center justify-center shrink-0 text-xs">
                    ✓
                  </span>
                  <span className="font-bold text-slate-800">{item.label}</span>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-500 text-slate-950 shrink-0">
                  CONFORME
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          OUTIL N°7 – TABLEAU PRIME & PERFORMANCE (TPP)
          ══════════════════════════════════════════════════════════════════════ */}
      {activeTool === 'TPP' && (
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-600">
                Responsable : Direction + Contrôle • Périodicité : Semestrielle
              </span>
              <h3 className="text-base font-black text-slate-900 mt-0.5">
                Outil N°7 – Tableau Prime & Performance (TPP)
              </h3>
              <p className="text-xs text-slate-500">Objectif : Justifier objectivement chaque prime versée aux équipes.</p>
            </div>
            <span className="text-xs font-black text-emerald-700">Total S1 : 366 500 FCFA</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] font-bold">
                  <th className="py-2.5 px-3">Axe de Performance</th>
                  <th className="py-2.5 px-3 text-center">Budget / Seuil Réf.</th>
                  <th className="py-2.5 px-3 text-center">Réalisé Réel</th>
                  <th className="py-2.5 px-3 text-center">Économie / Gain Net</th>
                  <th className="py-2.5 px-3 text-center">% Prime Redistribuée</th>
                  <th className="py-2.5 px-3 text-right">Montant Prime Allouée</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-3 px-3 font-bold text-slate-800">Maintenance Préventive (Outil préservé)</td>
                  <td className="py-3 px-3 text-center font-mono text-slate-600">1 200 000 FCFA</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">820 000 FCFA</td>
                  <td className="py-3 px-3 text-center font-mono text-emerald-700 font-bold">+380 000 FCFA</td>
                  <td className="py-3 px-3 text-center font-black text-slate-900">30 %</td>
                  <td className="py-3 px-3 text-right font-black text-indigo-900 font-mono">114 000 FCFA</td>
                </tr>

                <tr>
                  <td className="py-3 px-3 font-bold text-slate-800">Rendement Matière Première</td>
                  <td className="py-3 px-3 text-center font-bold text-slate-600">35 alv/kg</td>
                  <td className="py-3 px-3 text-center font-bold text-slate-900">36.4 alv/kg</td>
                  <td className="py-3 px-3 text-center font-mono text-emerald-700 font-bold">2 300 kg sauvés</td>
                  <td className="py-3 px-3 text-center font-black text-slate-900">20 %</td>
                  <td className="py-3 px-3 text-right font-black text-indigo-900 font-mono">115 000 FCFA</td>
                </tr>

                <tr>
                  <td className="py-3 px-3 font-bold text-slate-800">Discipline Eau & Processus</td>
                  <td className="py-3 px-3 text-center font-mono text-slate-600">1 080 000 FCFA</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">890 000 FCFA</td>
                  <td className="py-3 px-3 text-center font-mono text-emerald-700 font-bold">+190 000 FCFA</td>
                  <td className="py-3 px-3 text-center font-black text-slate-900">25 %</td>
                  <td className="py-3 px-3 text-right font-black text-indigo-900 font-mono">47 500 FCFA</td>
                </tr>

                <tr>
                  <td className="py-3 px-3 font-bold text-slate-800">Prime de Productivité Extra-Cible</td>
                  <td className="py-3 px-3 text-center font-bold text-slate-600">353 600 alv/m</td>
                  <td className="py-3 px-3 text-center font-bold text-slate-900">363 333 alv/m</td>
                  <td className="py-3 px-3 text-center font-bold text-emerald-700 font-mono">+9 733 alv/m</td>
                  <td className="py-3 px-3 text-center font-black text-slate-900">Barème Tranche</td>
                  <td className="py-3 px-3 text-right font-black text-indigo-900 font-mono">90 000 FCFA</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── REGISTRE HISTORIQUE DES AUDITS SYSTÈME ── */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
            <h3 className="text-sm font-black text-slate-900">
              Journal des Audits & Contrôles Opérationnels Récents ({auditLogs.length})
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">Horodatage sécurisé</span>
            <button
              type="button"
              onClick={() => exportAuditRegisterPdf(auditLogs, 'Journal des Audits & Contrôles Opérationnels', '#4f46e5')}
              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-[10px] inline-flex items-center gap-1 border border-indigo-200 cursor-pointer shadow-sm transition-all"
              title="Imprimer le registre des audits opérationnels A4"
            >
              <Printer className="w-3 h-3 text-indigo-600" />
              <span>Registre A4</span>
            </button>
          </div>
        </div>

        <div className="mt-3 divide-y divide-slate-100 max-h-72 overflow-y-auto">
          {auditLogs.map(log => (
            <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-400">{log.timestamp.slice(0, 16).replace('T', ' ')}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-800">
                    {log.action}
                  </span>
                  <strong className="text-slate-900">{log.userNom}</strong>
                </div>
                <p className="text-slate-600 mt-0.5">{log.description}</p>
              </div>
              <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-indigo-50 text-indigo-700 shrink-0">
                {log.entite}
              </span>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
};
