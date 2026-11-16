import React, { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEFAULT_FACTORY_PARAMETERS } from '../../db/database';
import { FactorySystemParameters, User } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import {
  Sliders, Save, RotateCcw, Download, Upload, ShieldAlert,
  CheckCircle2, AlertTriangle, Factory, ShoppingCart, DollarSign,
  Database, RefreshCw, FileText, Check, Lock, Cpu, FileSpreadsheet,
  Percent, Gauge, Award, Target, Flame, Droplets, Layers, Wrench
} from 'lucide-react';
import { ImportCsvModal } from '../../components/ImportCsvModal';
import { downloadClientCsvTemplate, downloadRawMaterialsCsvTemplate } from '../../services/csvImportService';
import { downloadBackupFile, restoreDatabaseFromBackup } from '../../services/backupService';

interface ParametresSystemeModuleProps {
  currentUser?: User | null;
}

export const ParametresSystemeModule: React.FC<ParametresSystemeModuleProps> = ({ currentUser }) => {
  const { currentTheme } = useTheme();
  const settingsList = useLiveQuery(() => db.factorySettings.toArray()) || [];
  const currentSettings = settingsList[0] || DEFAULT_FACTORY_PARAMETERS;

  const [activeTab, setActiveTab] = useState<'INDUSTRIEL' | 'NORMES_SEUILS' | 'COMMERCIAL' | 'FINANCIER' | 'SAUVEGARDE'>('INDUSTRIEL');

  const [formData, setFormData] = useState<FactorySystemParameters>(DEFAULT_FACTORY_PARAMETERS);
  const [motifModification, setMotifModification] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // État pour la restauration de sauvegarde
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [activeCsvImport, setActiveCsvImport] = useState<'CLIENTS' | 'MATIERES_PREMIERES' | null>(null);

  useEffect(() => {
    if (currentSettings) {
      setFormData(currentSettings);
    }
  }, [currentSettings]);

  const handleChange = (field: keyof FactorySystemParameters, value: any) => {
    setFormData(prev => ({
      ...prev,
      [field]: typeof prev[field] === 'number' ? Number(value) : value
    }));
  };

  // Enregistrement des paramètres avec traçabilité Audit Log (Page 22 du CDC)
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    if (!motifModification.trim()) {
      setSaveError('Le motif de modification est obligatoire selon la section 9.3 du Cahier des Charges.');
      return;
    }

    try {
      const today = new Date().toISOString().split('T')[0];
      const userNom = currentUser?.name || 'Administrateur Usine';
      const userRole = currentUser?.role || 'DIRECTEUR_USINE';

      const updatedSettings: FactorySystemParameters = {
        ...formData,
        id: 'settings-default',
        derniereModification: today,
        modifiePar: `${userNom} (${userRole})`,
        motifDerniereModification: motifModification
      };

      await db.factorySettings.put(updatedSettings);

      // Traçabilité dans l'Audit Log (CDC Page 22)
      await db.auditLogs.add({
        id: `audit-param-${Date.now()}`,
        timestamp: new Date().toISOString(),
        userNom,
        userRole,
        action: 'MODIFICATION_PARAMETRES_SYSTEME',
        entite: 'PARAMETRES_USINE',
        description: `Mise à jour des paramètres système et normes de pourcentages. Motif : ${motifModification}`,
        nouvelleValeur: JSON.stringify({
          cadenceCible: updatedSettings.cadenceReelleCible,
          seuilVertRebut: updatedSettings.seuilVertRebut,
          seuilRougeRebut: updatedSettings.seuilRougeRebut,
          dispoMachine: updatedSettings.seuilDisponibiliteMachineMinPourcent,
          primeMaint: updatedSettings.primePourcentEconomieMaintenance,
          primeMat: updatedSettings.primePourcentValeurMatiereEconomisee,
          primeEau: updatedSettings.primePourcentEconomieEau
        })
      });

      setSaveSuccess(true);
      setMotifModification('');
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err) {
      setSaveError('Erreur lors de la sauvegarde des paramètres.');
    }
  };

  // Réinitialiser aux valeurs de référence du Cahier des Charges (Page 21)
  const handleResetToDefaultCDC = async () => {
    if (!window.confirm('Voulez-vous réinitialiser tous les paramètres aux valeurs officielles du Cahier des Charges (Version 1.0) ?')) {
      return;
    }
    setFormData(DEFAULT_FACTORY_PARAMETERS);
    setMotifModification('Rétablissement des valeurs standards du Cahier des Charges et de la convention de performance');
  };

  // Export d'une sauvegarde complète JSON (Test 12 du CDC)
  const handleExportBackupJSON = async () => {
    try {
      await downloadBackupFile(currentUser?.name || 'Direction Usine', currentUser?.role || 'DIRECTEUR_USINE');
    } catch (err) {
      alert('Erreur lors de la génération de la sauvegarde.');
    }
  };

  // Restauration d'une sauvegarde JSON (Test 12 du CDC)
  const handleImportBackupJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        setIsRestoring(true);
        setRestoreStatus('Lecture du fichier de sauvegarde...');
        const jsonContent = event.target?.result as string;
        const data = JSON.parse(jsonContent);

        const confirmRestore = window.confirm(
          `Attention : Vous allez restaurer les données issues de la sauvegarde du ${data.meta?.exportDate || 'date inconnue'}. Cette opération remplacera les enregistrements actuels. Continuer ?`
        );
        if (!confirmRestore) {
          setIsRestoring(false);
          setRestoreStatus(null);
          return;
        }

        const res = await restoreDatabaseFromBackup(
          data,
          currentUser?.name || 'Direction Usine',
          currentUser?.role || 'SUPER_ADMIN'
        );

        setRestoreStatus(res.message);
        setTimeout(() => {
          setRestoreStatus(null);
          window.location.reload();
        }, 1200);
      } catch (err: any) {
        setRestoreStatus(`Erreur : ${err?.message || 'Échec de restauration'}`);
      } finally {
        setIsRestoring(false);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      {/* En-tête du Module */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg text-xs font-black uppercase tracking-wider bg-slate-900 text-amber-400">
              Module 7 • Administration CDC
            </span>
            <span className="text-xs text-slate-700 font-bold">Section 9 & 13 du Cahier des Charges • Normes Industrielles</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 mt-1">
            Paramètres Industriels, Normes de Seuils & Tarifs
          </h1>
          <p className="text-xs text-slate-700 font-bold mt-1">
            Gestion centralisée des valeurs de référence, pourcentages de seuils, cadences et clés de redistribution des primes.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleResetToDefaultCDC}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-black text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            title="Rétablir les valeurs de la maquette CDC"
          >
            <RotateCcw className="w-4 h-4 text-slate-500" />
            Valeurs CDC Standard
          </button>
        </div>
      </div>

      {/* Bandeau d'information sur la dernière révision */}
      <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <div>
            <span className="font-black text-amber-950">Dernière révision validée : </span>
            <span className="text-amber-800 font-bold">{formData.derniereModification || '25/10/2026'}</span>
            <span className="text-amber-700"> par </span>
            <span className="font-bold text-amber-900">{formData.modifiePar || 'Direction Générale'}</span>
          </div>
        </div>
        <div className="text-amber-800 italic font-semibold">
          « {formData.motifDerniereModification || 'Paramètres initiaux conformes CDC'} »
        </div>
      </div>

      {/* Onglets de navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('INDUSTRIEL')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === 'INDUSTRIEL'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Factory className="w-4 h-4 text-amber-400" />
          9.1 Paramètres Industriels
        </button>

        <button
          onClick={() => setActiveTab('NORMES_SEUILS')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === 'NORMES_SEUILS'
              ? 'bg-indigo-600 text-white shadow-md ring-2 ring-indigo-300'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Percent className="w-4 h-4 text-amber-300" />
          Normes & Pourcentages de Seuil (%)
        </button>

        <button
          onClick={() => setActiveTab('COMMERCIAL')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === 'COMMERCIAL'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <ShoppingCart className="w-4 h-4 text-purple-400" />
          9.2 Paramètres Commerciaux & Tarifs
        </button>

        <button
          onClick={() => setActiveTab('FINANCIER')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === 'FINANCIER'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <DollarSign className="w-4 h-4 text-emerald-400" />
          9.3 Paramètres Financiers & Forfaits
        </button>

        <button
          onClick={() => setActiveTab('SAUVEGARDE')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeTab === 'SAUVEGARDE'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Database className="w-4 h-4 text-sky-400" />
          Test 12 • Sauvegarde & Restauration
        </button>
      </div>

      {/* Messages de succès / erreur */}
      {saveSuccess && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 p-4 rounded-2xl flex items-center gap-3 text-xs font-bold animate-fadeIn">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          Paramètres et normes de seuils mis à jour avec succès et consignés dans le Journal d'Audit (CDC Règle 4 & 7).
        </div>
      )}

      {saveError && (
        <div className="bg-rose-50 border border-rose-300 text-rose-800 p-4 rounded-2xl flex items-center gap-3 text-xs font-bold animate-fadeIn">
          <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
          {saveError}
        </div>
      )}

      {/* ── ONGLET 1 : PARAMÈTRES INDUSTRIELS ── */}
      {activeTab === 'INDUSTRIEL' && (
        <form onSubmit={handleSaveSettings} className="space-y-6 animate-fadeIn">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* Cadence Nominale */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Cadence Nominale Machine
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.cadenceNominale}
                  onChange={(e) => handleChange('cadenceNominale', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">alv / heure</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Référence théorique constructeur (2 000 alv/h)</p>
            </div>

            {/* Taux de Rendement Retenu */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Taux de Rendement Retenu (TRS Cible)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.tauxRendementRetenu}
                  onChange={(e) => handleChange('tauxRendementRetenu', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Standard de performance retenu : 85 %</p>
            </div>

            {/* Cadence Réelle Cible */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Cadence Réelle Cible
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.cadenceReelleCible}
                  onChange={(e) => handleChange('cadenceReelleCible', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">alv / heure</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">2 000 × 85% = 1 700 alvéoles/h effectives</p>
            </div>

            {/* Heures effectives par jour */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Durée Effective par Jour
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.heuresEffectivesParJour}
                  onChange={(e) => handleChange('heuresEffectivesParJour', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">heures / jour</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Base shift standard : 8 heures (1 700 × 8 = 13 600 alv/j)</p>
            </div>

            {/* Jours de production par mois */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Jours de Production Mensuelle
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.joursProductionParMois}
                  onChange={(e) => handleChange('joursProductionParMois', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">jours / mois</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">13 600 × 26 = 353 600 alvéoles/mois</p>
            </div>

            {/* Rendement matière */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Rendement Matière Première
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.rendementMatiereAlvParKg}
                  onChange={(e) => handleChange('rendementMatiereAlvParKg', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">alvéoles / kg papier</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Ratio matière standard : 35 alvéoles par kg de carton recyclé</p>
            </div>

            {/* Seuils de Rebut */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Seuil Rebut Vert (Acceptable)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.1"
                  value={formData.seuilVertRebut}
                  onChange={(e) => handleChange('seuilVertRebut', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">≤ 3% = Performance optimale</p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Seuil Rebut Rouge (Critique)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.1"
                  value={formData.seuilRougeRebut}
                  onChange={(e) => handleChange('seuilRougeRebut', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">&gt; 5% = Alerte rouge et arrêt/ajustement obligatoire</p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Besoin Mensuel Matière (Carton)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.besoinMensuelPapierKg}
                  onChange={(e) => handleChange('besoinMensuelPapierKg', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">kg / mois</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Consommation prévisionnelle d'environ 10,1 tonnes/mois</p>
            </div>
          </div>

          {/* Justification obligatoire de la modification (CDC Page 22) */}
          <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-3">
            <label className="text-xs font-black text-slate-900 uppercase tracking-wide flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              Motif de modification obligatoire (CDC Règle de traçabilité page 22)
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Réglage de la cadence réelle suite à maintenance sur les moteurs"
              value={motifModification}
              onChange={(e) => setMotifModification(e.target.value)}
              className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-slate-900"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="flex items-center gap-2 px-6 py-2.5 bg-slate-900 text-white text-xs font-black rounded-xl hover:bg-slate-800 transition-colors shadow-md cursor-pointer"
              >
                <Save className="w-4 h-4 text-amber-400" />
                Valider & Enregistrer dans le Journal d'Audit
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ── ONGLET 2 : NOUVEAU VOLET COMPLET - NORMES DES POURCENTAGES DE SEUIL ── */}
      {activeTab === 'NORMES_SEUILS' && (
        <form onSubmit={handleSaveSettings} className="space-y-6 animate-fadeIn">
          
          {/* Bannière explicative des Normes de Pourcentages */}
          <div className="bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-900 p-6 rounded-3xl text-white shadow-md border border-indigo-500/30">
            <div className="flex items-start gap-4">
              <span className="p-3.5 rounded-2xl bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 shrink-0">
                <Percent className="w-8 h-8" />
              </span>
              <div>
                <span className="px-3 py-1 rounded-full text-[11px] font-black bg-indigo-500 text-slate-950 uppercase tracking-wider inline-block">
                  Référentiel Normatif Intangible
                </span>
                <h2 className="text-xl font-black text-white mt-1.5">
                  Normes des Pourcentages de Seuil Industriels, Primes & Qualité
                </h2>
                <p className="text-xs text-indigo-200 mt-1 max-w-3xl leading-relaxed">
                  Ces pourcentages constituent la <strong>matrice contractuelle et opérationnelle</strong> de l'usine BS Alvéoles. 
                  Ils pilotent automatiquement le système d'alerte, les jauges de conformité des tableaux de bord, les 
                  audits opérationnels ainsi que le barème de redistribution des primes semestrielles d'équipe.
                </p>
              </div>
            </div>
          </div>

          {/* 1. Normes Qualité, Rebut & Humidité (%) */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <span className="p-2 rounded-xl bg-rose-50 text-rose-600 font-black">
                <Flame className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                  1. Normes de Rebuts, Pertes & Humidité Qualité (%)
                </h3>
                <p className="text-xs text-slate-500">
                  Tolérances d'acceptation et critères éliminatoires pour la conformité des alvéoles 30 œufs.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Seuil Rebut Vert */}
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2">
                <label className="text-xs font-black text-emerald-950 block">
                  Seuil Rebut Optimal (Vert)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={formData.seuilVertRebut}
                    onChange={(e) => handleChange('seuilVertRebut', e.target.value)}
                    className="w-full px-3 py-2 border border-emerald-300 rounded-xl font-black text-emerald-950 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-emerald-700 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-emerald-800 font-medium">Norme : ≤ 3.0 % de rebuts = Zone d'excellence</p>
              </div>

              {/* Seuil Rebut Rouge */}
              <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200 space-y-2">
                <label className="text-xs font-black text-rose-950 block">
                  Seuil Rebut Critique (Rouge)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="15"
                    value={formData.seuilRougeRebut}
                    onChange={(e) => handleChange('seuilRougeRebut', e.target.value)}
                    className="w-full px-3 py-2 border border-rose-300 rounded-xl font-black text-rose-950 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-rose-700 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-rose-800 font-medium">Norme : &gt; 5.0 % = Alerte rouge & exclusion de primes</p>
              </div>

              {/* Taux Perte Déchet Tri Papier */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="text-xs font-black text-slate-900 block">
                  Perte Max au Tri Papier Recyclé
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="20"
                    value={formData.seuilPerteTriPapierMaxPourcent ?? 5.0}
                    onChange={(e) => handleChange('seuilPerteTriPapierMaxPourcent', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-slate-600 font-medium">Tolérance max de cartons souillés ou plastiques : ≤ 5 %</p>
              </div>

              {/* Plage Humidité Séchage */}
              <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-2">
                <label className="text-xs font-black text-amber-950 block">
                  Humidité Cible Séchage (Min - Max)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.5"
                    value={formData.seuilHumiditeResiduelleMinPourcent ?? 7.0}
                    onChange={(e) => handleChange('seuilHumiditeResiduelleMinPourcent', e.target.value)}
                    className="w-16 px-2 py-2 border border-amber-300 rounded-xl font-black text-amber-950 text-xs bg-white text-center"
                  />
                  <span className="text-xs font-bold text-amber-800">à</span>
                  <input
                    type="number"
                    step="0.5"
                    value={formData.seuilHumiditeResiduelleMaxPourcent ?? 9.0}
                    onChange={(e) => handleChange('seuilHumiditeResiduelleMaxPourcent', e.target.value)}
                    className="w-16 px-2 py-2 border border-amber-300 rounded-xl font-black text-amber-950 text-xs bg-white text-center"
                  />
                  <span className="text-xs font-bold text-amber-700 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-amber-800 font-medium">Norme carton rigide : 7.0 % à 9.0 % d'humidité</p>
              </div>
            </div>
          </div>

          {/* 2. Normes Rendement & Disponibilité Ligne (%) */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <span className="p-2 rounded-xl bg-blue-50 text-blue-600 font-black">
                <Gauge className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                  2. Normes de Rendement & Disponibilité Machine (%)
                </h3>
                <p className="text-xs text-slate-500">
                  Performance opérationnelle de la mouleuse rotative Shuliy SL-4-4 et de la ligne de production.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* TRS Cible */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="text-xs font-black text-slate-900 block">
                  Taux de Rendement Retenu (TRS Ligne)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="1"
                    min="50"
                    max="100"
                    value={formData.tauxRendementRetenu}
                    onChange={(e) => handleChange('tauxRendementRetenu', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-slate-600 font-medium">Standard industriel : 85 % de la vitesse nominale</p>
              </div>

              {/* Disponibilité Machine Min */}
              <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-200 space-y-2">
                <label className="text-xs font-black text-indigo-950 block">
                  Disponibilité Machine Minimale
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="1"
                    min="50"
                    max="100"
                    value={formData.seuilDisponibiliteMachineMinPourcent ?? 90.0}
                    onChange={(e) => handleChange('seuilDisponibiliteMachineMinPourcent', e.target.value)}
                    className="w-full px-3 py-2 border border-indigo-300 rounded-xl font-black text-indigo-950 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-indigo-700 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-indigo-800 font-medium">Norme contractuelle : Disponibilité ≥ 90 % obligatoire</p>
              </div>

              {/* Tolérance Écart Inventaire */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="text-xs font-black text-slate-900 block">
                  Tolérance Écart d'Inventaire
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="10"
                    value={formData.seuilEcartInventaireTolerePourcent ?? 2.0}
                    onChange={(e) => handleChange('seuilEcartInventaireTolerePourcent', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-slate-600 font-medium">Écart max physique vs théorique accepté : ≤ 2.0 %</p>
              </div>
            </div>
          </div>

          {/* 3. Normes des Pourcentages de Primes de Performance (Document Contractuel) */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <span className="p-2 rounded-xl bg-amber-50 text-amber-600 font-black">
                <Award className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                  3. Normes des Pourcentages de Redistribution des Primes Semestrielles
                </h3>
                <p className="text-xs text-slate-500">
                  Clés contractuelles de redistribution des économies générées par les équipes de production (Semestre de 6 mois).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Prime Maintenance % */}
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                <span className="text-[10px] font-black uppercase text-indigo-700 px-2 py-0.5 rounded-full bg-indigo-100 inline-block">
                  Axe Maintenance
                </span>
                <label className="text-xs font-black text-indigo-950 block">
                  Part Économie Maintenance
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="50"
                    value={formData.primePourcentEconomieMaintenance ?? 30.0}
                    onChange={(e) => handleChange('primePourcentEconomieMaintenance', e.target.value)}
                    className="w-full px-3 py-2 border border-indigo-300 rounded-xl font-black text-indigo-950 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-indigo-700 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-indigo-800 font-medium">
                  Réf. contractuelle : <strong>30 %</strong> de l'économie nette (base 1 200 000 FCFA/semestre)
                </p>
              </div>

              {/* Prime Rendement Matière % */}
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                <span className="text-[10px] font-black uppercase text-emerald-700 px-2 py-0.5 rounded-full bg-emerald-100 inline-block">
                  Axe Matière
                </span>
                <label className="text-xs font-black text-emerald-950 block">
                  Part Matière Économisée
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="50"
                    value={formData.primePourcentValeurMatiereEconomisee ?? 20.0}
                    onChange={(e) => handleChange('primePourcentValeurMatiereEconomisee', e.target.value)}
                    className="w-full px-3 py-2 border border-emerald-300 rounded-xl font-black text-emerald-950 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-emerald-700 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-emerald-800 font-medium">
                  Réf. contractuelle : <strong>20 %</strong> de la valeur économisée (si rendement ≥ 36 alv/kg)
                </p>
              </div>

              {/* Prime Eau & Process % */}
              <div className="p-4 rounded-2xl bg-cyan-50/70 border border-cyan-200 space-y-2">
                <span className="text-[10px] font-black uppercase text-cyan-700 px-2 py-0.5 rounded-full bg-cyan-100 inline-block">
                  Axe Eau & Énergie
                </span>
                <label className="text-xs font-black text-cyan-950 block">
                  Part Économie Eau & Process
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="50"
                    value={formData.primePourcentEconomieEau ?? 25.0}
                    onChange={(e) => handleChange('primePourcentEconomieEau', e.target.value)}
                    className="w-full px-3 py-2 border border-cyan-300 rounded-xl font-black text-cyan-950 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-cyan-700 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-cyan-800 font-medium">
                  Réf. contractuelle : <strong>25 %</strong> de l'économie nette (base 1 080 000 FCFA/semestre)
                </p>
              </div>

              {/* Plafond Global Primes % */}
              <div className="p-4 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-2">
                <span className="text-[10px] font-black uppercase text-purple-700 px-2 py-0.5 rounded-full bg-purple-100 inline-block">
                  Clause Anti-Dérive
                </span>
                <label className="text-xs font-black text-purple-950 block">
                  Plafond / Résultat Brut
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="1"
                    min="5"
                    max="50"
                    value={formData.plafondMaxPrimesResultatBrutPourcent ?? 20.0}
                    onChange={(e) => handleChange('plafondMaxPrimesResultatBrutPourcent', e.target.value)}
                    className="w-full px-3 py-2 border border-purple-300 rounded-xl font-black text-purple-950 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-purple-700 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-purple-800 font-medium">
                  Sécurité investisseurs : Total primes ≤ <strong>20 %</strong> du résultat brut semestriel
                </p>
              </div>
            </div>
          </div>

          {/* 4. Normes des Pourcentages de Stocks & Réapprovisionnement (%) */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <span className="p-2 rounded-xl bg-amber-50 text-amber-600 font-black">
                <Layers className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                  4. Normes des Pourcentages de Stocks & Seuils de Réapprovisionnement
                </h3>
                <p className="text-xs text-slate-500">
                  Déclenchement automatique des alertes de réapprovisionnement pour les balles de carton et intrants chimiques.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="text-xs font-black text-slate-900 block">
                  Seuil Stock Sécurité Papier (% Capacité)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="1"
                    min="5"
                    max="50"
                    value={formData.seuilAlerteStockSecuriteMatierePourcent ?? 20.0}
                    onChange={(e) => handleChange('seuilAlerteStockSecuriteMatierePourcent', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-slate-600 font-medium">Alerte commande fournisseur dès que le stock descend à 20 %</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="text-xs font-black text-slate-900 block">
                  Seuil Critique Intrants Chimiques (% Stock)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="1"
                    min="5"
                    max="50"
                    value={formData.seuilAlerteCritiqueIntrantsPourcent ?? 15.0}
                    onChange={(e) => handleChange('seuilAlerteCritiqueIntrantsPourcent', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-slate-600 font-medium">Alerte réapprovisionnement AKD, amidon, antimousse et talc</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="text-xs font-black text-slate-900 block">
                  Remise Commerciale Maximale Autorisée
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="20"
                    value={formData.tauxRemiseMaxPourcent}
                    onChange={(e) => handleChange('tauxRemiseMaxPourcent', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm bg-white"
                  />
                  <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
                </div>
                <p className="text-[11px] text-slate-600 font-medium">Plafond commercial strict fixé par la direction (10 % max)</p>
              </div>
            </div>
          </div>

          {/* Justification obligatoire et soumission */}
          <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-3">
            <label className="text-xs font-black text-slate-900 uppercase tracking-wide flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              Motif de modification des normes et seuils obligatoire (CDC Page 22)
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Ajustement semestriel des seuils normatifs après revue d'audit et accord de direction"
              value={motifModification}
              onChange={(e) => setMotifModification(e.target.value)}
              className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-slate-900"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white text-xs font-black rounded-xl hover:bg-indigo-500 transition-colors shadow-md cursor-pointer"
              >
                <Save className="w-4 h-4 text-amber-300" />
                Valider & Enregistrer les Normes de Seuils dans l'Audit
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ── ONGLET 3 : PARAMÈTRES COMMERCIAUX ── */}
      {activeTab === 'COMMERCIAL' && (
        <form onSubmit={handleSaveSettings} className="space-y-6 animate-fadeIn">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* Taille du lot commercial */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Taille du Lot Commercial (Unité de référence CDC)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.tailleLotCommercial}
                  onChange={(e) => handleChange('tailleLotCommercial', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">alvéoles / lot</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Unité contractuelle : fardeau de 100 alvéoles</p>
            </div>

            {/* Prix Contractuel unitaire */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Prix Contractuel Référence (Fermes partenaires)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.prixContractuelAlveole}
                  onChange={(e) => {
                    const alv = Number(e.target.value);
                    handleChange('prixContractuelAlveole', alv);
                    handleChange('prixContractuelLot', alv * formData.tailleLotCommercial);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">FCFA / alvéole</span>
              </div>
              <p className="text-[11px] text-emerald-800 font-bold">
                Soit {formData.prixContractuelAlveole * formData.tailleLotCommercial} FCFA le lot de 100 alvéoles
              </p>
            </div>

            {/* Prix Marché Ouvert */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Prix Marché Ouvert (Grossistes & Détail)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.prixMarcheOuvertAlveole}
                  onChange={(e) => {
                    const alv = Number(e.target.value);
                    handleChange('prixMarcheOuvertAlveole', alv);
                    handleChange('prixMarcheOuvertLot', alv * formData.tailleLotCommercial);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">FCFA / alvéole</span>
              </div>
              <p className="text-[11px] text-purple-800 font-bold">
                Soit {formData.prixMarcheOuvertAlveole * formData.tailleLotCommercial} FCFA le lot de 100 alvéoles
              </p>
            </div>

            {/* Part Contractuelle Visée */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Objectif de Couverture Contractuelle
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.partContractuelleViseePourcent}
                  onChange={(e) => {
                    const part = Number(e.target.value);
                    handleChange('partContractuelleViseePourcent', part);
                    handleChange('partMarcheOuvertPourcent', Math.max(0, 100 - part));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">CDC Recommandation 12.1 : Objectif 60% à 75% sous contrat</p>
            </div>

            {/* Part Marché Ouvert */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Part Marché Ouvert (Commerciaux & Spot)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  disabled
                  value={formData.partMarcheOuvertPourcent}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-700 text-sm bg-slate-100"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Complémentaire automatique : 100% - part contractuelle</p>
            </div>

            {/* Durée indicative des contrats */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Durée Indicative des Contrats B2B
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.dureeIndicativeContratsMois}
                  onChange={(e) => handleChange('dureeIndicativeContratsMois', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">mois</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Standard : 6 à 12 mois de sécurisation de débouchés</p>
            </div>
          </div>

          <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-3">
            <label className="text-xs font-black text-slate-900 uppercase tracking-wide flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              Motif de révision tarifaire obligatoire (CDC Page 22)
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Révision semestrielle des tarifs contractuels selon cours des matières"
              value={motifModification}
              onChange={(e) => setMotifModification(e.target.value)}
              className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-slate-900"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="flex items-center gap-2 px-6 py-2.5 bg-slate-900 text-white text-xs font-black rounded-xl hover:bg-slate-800 transition-colors shadow-md cursor-pointer"
              >
                <Save className="w-4 h-4 text-amber-400" />
                Valider les Tarifs & Historiser
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ── ONGLET 4 : PARAMÈTRES FINANCIERS ── */}
      {activeTab === 'FINANCIER' && (
        <form onSubmit={handleSaveSettings} className="space-y-6 animate-fadeIn">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* Prix d'Achat du Papier */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Prix d'Achat Papier Carton Rendu Usine
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.prixAchatPapierKg}
                  onChange={(e) => handleChange('prixAchatPapierKg', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">FCFA / kg</span>
              </div>
              <p className="text-[11px] text-emerald-800 font-bold">Tarif contractuel négocié : 250 FCFA / kg</p>
            </div>

            {/* Forfait transport mensuel */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Forfait Transport Mensuel Papier
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.forfaitTransportPapierMensuel}
                  onChange={(e) => handleChange('forfaitTransportPapierMensuel', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">FCFA / mois</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Standard logistique : 300 000 FCFA / mois</p>
            </div>

            {/* Coût kWh Senelec */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Coût Énergie Électrique (Senelec)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.coutKwhElectricite}
                  onChange={(e) => handleChange('coutKwhElectricite', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">FCFA / kWh</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Tarif moyenne tension industrielle : 115 FCFA / kWh</p>
            </div>

            {/* Coût m3 eau */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Coût Eau Industrielle (Sénégalaise des Eaux)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.coutM3Eau}
                  onChange={(e) => handleChange('coutM3Eau', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">FCFA / m³</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Tarif moyen d'appoint : 650 FCFA / m³</p>
            </div>

            {/* ── Seuils Eau Industrielle & Circuit Fermé ── */}
            <div className="bg-cyan-50 p-5 rounded-2xl border-2 border-cyan-200 shadow-sm space-y-4 col-span-full">
              <div className="flex items-center gap-2 pb-2 border-b border-cyan-200">
                <span className="text-lg">💧</span>
                <div>
                  <p className="text-xs font-black text-cyan-900 uppercase tracking-wide">Paramètres Eau Procédé & Circuit Fermé</p>
                  <p className="text-[10px] text-cyan-700">Seuils d'alerte pour le recyclage de l'eau de production (moulage alvéoles)</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Volume standard par cycle */}
                <div className="bg-white p-4 rounded-xl border border-cyan-200 space-y-2">
                  <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                    Volume Eau Standard par Cycle (m³)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="5"
                      min="10"
                      value={formData.volumeEauCycleStandardM3 ?? 100}
                      onChange={(e) => handleChange('volumeEauCycleStandardM3', e.target.value)}
                      className="w-full px-3 py-2 border border-cyan-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-cyan-500"
                    />
                    <span className="text-xs font-bold text-slate-500 shrink-0">m³</span>
                  </div>
                  <p className="text-[11px] text-cyan-700 font-bold">Eau injectée au pulpeur par run de production (référence)</p>
                </div>

                {/* Seuil alerte niveau bâche */}
                <div className="bg-white p-4 rounded-xl border border-amber-200 space-y-2">
                  <label className="text-xs font-black text-amber-800 uppercase tracking-wide flex items-center gap-1.5">
                    <span>⚠️</span> Seuil Alerte Niveau Bâche Min (m³)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="1"
                      min="5"
                      value={formData.seuilAlerteVolumeEauBacheMinM3 ?? 20}
                      onChange={(e) => handleChange('seuilAlerteVolumeEauBacheMinM3', e.target.value)}
                      className="w-full px-3 py-2 border border-amber-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-amber-500"
                    />
                    <span className="text-xs font-bold text-slate-500 shrink-0">m³</span>
                  </div>
                  <p className="text-[11px] text-amber-700 font-bold">Alerte rouge si niveau bâche de recyclage descend sous ce seuil</p>
                </div>

                {/* Seuil taux de recyclage min */}
                <div className="bg-white p-4 rounded-xl border border-red-200 space-y-2">
                  <label className="text-xs font-black text-red-800 uppercase tracking-wide flex items-center gap-1.5">
                    <span>🔴</span> Seuil Taux Recyclage Eau Min (%)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="5"
                      min="30"
                      max="100"
                      value={formData.seuilAlerteTauxRecyclageEauMinPourcent ?? 60}
                      onChange={(e) => handleChange('seuilAlerteTauxRecyclageEauMinPourcent', e.target.value)}
                      className="w-full px-3 py-2 border border-red-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-red-500"
                    />
                    <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
                  </div>
                  <p className="text-[11px] text-red-700 font-bold">Alerte si taux recyclage eau cycle {'<'} ce seuil (défaut machine pompe vide)</p>
                </div>

                {/* Tolérance écart volume eau */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
                  <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                    Tolérance Écart Volume Eau (%)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="1"
                      min="1"
                      max="30"
                      value={formData.seuilEcartVolumeEauTolerePourcent ?? 10}
                      onChange={(e) => handleChange('seuilEcartVolumeEauTolerePourcent', e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                    />
                    <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
                  </div>
                  <p className="text-[11px] text-slate-700 font-bold">Écart toléré entre volume théorique et volume réel mesuré par cycle</p>
                </div>
              </div>
            </div>

            {/* Délai de paiement */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Délai de Paiement par Défaut
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.delaiPaiementParDefautJours}
                  onChange={(e) => handleChange('delaiPaiementParDefautJours', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">jours</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Conditions générales : 15 jours fin de quinzaine</p>
            </div>

            {/* Taux de remise maximal */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Taux de Remise Commerciale Maximum
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={formData.tauxRemiseMaxPourcent}
                  onChange={(e) => handleChange('tauxRemiseMaxPourcent', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-bold text-slate-500 shrink-0">%</span>
              </div>
              <p className="text-[11px] text-slate-700 font-bold">Plafond commercial strict fixé par la direction : 10 %</p>
            </div>

            {/* Capital Initial Trésorerie */}
            <div className="bg-amber-50/60 p-5 rounded-2xl border-2 border-amber-300 shadow-sm space-y-2">
              <label className="text-xs font-black text-amber-950 uppercase tracking-wide flex items-center gap-1.5">
                <span>💰</span> Capital Initial Trésorerie Usine
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="500000"
                  min="0"
                  value={formData.capitalInitialTresorerie ?? 15000000}
                  onChange={(e) => handleChange('capitalInitialTresorerie', e.target.value)}
                  className="w-full px-3 py-2 border border-amber-400 bg-white rounded-xl font-black text-slate-900 text-sm focus:ring-2 focus:ring-amber-500"
                />
                <span className="text-xs font-bold text-slate-600 shrink-0">FCFA</span>
              </div>
              <p className="text-[11px] text-amber-900 font-bold">
                Solde de départ distribué (Banque 60%, Caisse 8%, Wave 18%, OM 14%) : {((formData.capitalInitialTresorerie ?? 15000000)).toLocaleString('fr-FR')} FCFA
              </p>
            </div>
          </div>

          <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-3">
            <label className="text-xs font-black text-slate-900 uppercase tracking-wide flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              Motif de modification financière obligatoire (CDC Page 22)
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Évolution du barème Senelec ou indexation carburant"
              value={motifModification}
              onChange={(e) => setMotifModification(e.target.value)}
              className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-slate-900"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="flex items-center gap-2 px-6 py-2.5 bg-slate-900 text-white text-xs font-black rounded-xl hover:bg-slate-800 transition-colors shadow-md cursor-pointer"
              >
                <Save className="w-4 h-4 text-amber-400" />
                Valider les Paramètres Financiers & Sauvegarder
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ── ONGLET 5 : SAUVEGARDE & RESTAURATION ── */}
      {activeTab === 'SAUVEGARDE' && (
        <div className="space-y-6 animate-fadeIn">
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div>
              <h3 className="text-base font-black text-slate-900">
                Sauvegarde & Restauration Complète de la Base de Données
              </h3>
              <p className="text-xs text-slate-700 font-bold mt-1">
                Garantissez la pérennité de votre usine en exportant régulièrement une copie de sécurité intégrale au format JSON chiffré.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              {/* Carte Exportation */}
              <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center font-black">
                    <Download className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-900 uppercase">Sauvegarder l'Usine</h4>
                    <span className="text-[11px] text-slate-500 font-semibold">Toutes les tables (stocks, ventes, clients, audit)</span>
                  </div>
                </div>
                <p className="text-xs text-slate-700 font-semibold leading-relaxed">
                  Génère un fichier de sauvegarde horodaté téléchargeable sur votre ordinateur ou clé USB.
                </p>
                <button
                  type="button"
                  onClick={handleExportBackupJSON}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 text-amber-400" />
                  Exporter la Sauvegarde JSON
                </button>
              </div>

              {/* Carte Restauration */}
              <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-900 uppercase">Restaurer une Sauvegarde</h4>
                    <span className="text-[11px] text-slate-500 font-semibold">Récupération d'un fichier .json antérieur</span>
                  </div>
                </div>
                <p className="text-xs text-slate-700 font-semibold leading-relaxed">
                  Permet de rétablir l'état complet de l'usine à partir d'un fichier de sauvegarde officiel valide.
                </p>
                <div className="space-y-2">
                  <label className="w-full py-2.5 px-4 bg-white border border-slate-300 hover:border-slate-400 text-slate-800 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-colors cursor-pointer">
                    <Upload className="w-4 h-4 text-amber-600" />
                    {isRestoring ? 'Restauration en cours...' : 'Sélectionner le Fichier .JSON'}
                    <input
                      type="file"
                      accept=".json"
                      onChange={handleImportBackupJSON}
                      disabled={isRestoring}
                      className="hidden"
                    />
                  </label>
                  {restoreStatus && (
                    <p className="text-[11px] font-bold text-center text-slate-700">{restoreStatus}</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Section Importation de Fichiers Métier (CSV / Excel) */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Importation de Données Métier depuis Fichiers (CSV / Excel)
                </h3>
                <p className="text-xs text-slate-600 font-medium">
                  Téléchargez un modèle vierge au format Excel/CSV, remplissez vos données, puis importez-les dans l'usine en 1 clic.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              {/* Carte Clients */}
              <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-900 text-sm">Portefeuille Clients B2B</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">Fichier CSV</span>
                </div>
                <p className="text-xs text-slate-500">
                  Importez vos fermes avicoles, grossistes d'emballages, couvoirs et supermarchés avec contacts et adresses.
                </p>
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={downloadClientCsvTemplate}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:border-slate-300 text-slate-700 text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Modèle CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveCsvImport('CLIENTS')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Importer
                  </button>
                </div>
              </div>

              {/* Carte Matières Premières */}
              <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-900 text-sm">Matières Premières & Balles</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Fichier CSV</span>
                </div>
                <p className="text-xs text-slate-500">
                  Importez les stocks de balles de cartons ondulés (OCC), journaux, amidon et consommables usine.
                </p>
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={downloadRawMaterialsCsvTemplate}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:border-slate-300 text-slate-700 text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Modèle CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveCsvImport('MATIERES_PREMIERES')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Importer
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>
      )}

      {/* Modal d'importation CSV dynamique */}
      {activeCsvImport && (
        <ImportCsvModal
          type={activeCsvImport}
          onClose={() => setActiveCsvImport(null)}
        />
      )}
    </div>
  );
};
