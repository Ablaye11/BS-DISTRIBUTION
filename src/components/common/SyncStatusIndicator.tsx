import React, { useState, useEffect } from 'react';
import { cloudSyncService, SyncStatusState } from '../../services/syncService';
import { Cloud, CloudOff, RefreshCw, Users, Server, Check, AlertCircle, X, Wifi } from 'lucide-react';

export const SyncStatusIndicator: React.FC = () => {
  const [syncState, setSyncState] = useState<SyncStatusState>(cloudSyncService.getStatus());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(syncState.serverUrl);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    const unsubscribe = cloudSyncService.subscribe((state) => {
      setSyncState(state);
      setServerUrlInput(state.serverUrl);
    });
    return unsubscribe;
  }, []);

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (serverUrlInput.trim()) {
      cloudSyncService.setServerUrl(serverUrlInput.trim());
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 2500);
    }
  };

  const handleForceSync = () => {
    cloudSyncService.forceSyncNow();
  };

  const getStatusBadge = () => {
    switch (syncState.status) {
      case 'CONNECTED':
        return (
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-black border transition-all cursor-pointer bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 shadow-2xs"
            title="Synchronisation Cloud active en temps réel. Cliquez pour configurer."
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="hidden sm:inline">En direct</span>
            <span className="bg-emerald-200/80 text-emerald-950 px-1.5 py-0.2 rounded-md text-[10px] flex items-center gap-0.5">
              <Users className="w-2.5 h-2.5" />
              {syncState.activeClientsCount}
            </span>
          </button>
        );

      case 'SYNCING':
        return (
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all cursor-pointer bg-blue-50 border-blue-300 text-blue-800 hover:bg-blue-100 shadow-2xs"
            title="Synchronisation en cours avec le serveur..."
          >
            <RefreshCw className="w-3 h-3 text-blue-600 animate-spin" />
            <span className="hidden sm:inline">Synchro...</span>
          </button>
        );

      case 'CONNECTING':
        return (
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all cursor-pointer bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100 shadow-2xs"
            title="Connexion au serveur Cloud en cours..."
          >
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span className="hidden sm:inline">Connexion...</span>
          </button>
        );

      case 'OFFLINE':
      default:
        return (
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all cursor-pointer bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100 shadow-2xs"
            title="Serveur Cloud injoignable. Fonctionnement local (IndexedDB) actif. Cliquez pour configurer l'URL."
          >
            <CloudOff className="w-3 h-3 text-rose-600" />
            <span className="hidden sm:inline">Hors-ligne</span>
            {syncState.pendingMutationsCount > 0 && (
              <span className="bg-rose-200 text-rose-950 px-1.5 py-0.2 rounded-md text-[9px] font-black">
                {syncState.pendingMutationsCount} en attente
              </span>
            )}
          </button>
        );
    }
  };

  return (
    <>
      {getStatusBadge()}

      {/* Modal de Configuration du Serveur de Synchronisation Cloud */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[300] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden font-sans">
            <div className="p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-amber-400">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black tracking-tight">Synchronisation Cloud Multi-Postes</h3>
                  <p className="text-[11px] text-slate-300">Tous les collaborateurs voient les mêmes données en direct</p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Statut de Connexion */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">État Actuel</span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className={`w-2.5 h-2.5 rounded-full ${
                      syncState.status === 'CONNECTED' ? 'bg-emerald-500' :
                      syncState.status === 'SYNCING' ? 'bg-blue-500 animate-spin' :
                      syncState.status === 'CONNECTING' ? 'bg-amber-500' : 'bg-rose-500'
                    }`} />
                    <span className="text-xs font-black text-slate-800">
                      {syncState.status === 'CONNECTED' ? '🟢 Connecté en temps réel' :
                       syncState.status === 'SYNCING' ? '🔵 Synchronisation en cours...' :
                       syncState.status === 'CONNECTING' ? '🟡 Connexion au serveur...' : '🔴 Déconnecté (Mode Local)'}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">En Ligne</span>
                  <span className="text-xs font-black text-indigo-700 flex items-center justify-end gap-1 mt-0.5">
                    <Users className="w-3.5 h-3.5" />
                    {syncState.activeClientsCount} appareil{syncState.activeClientsCount > 1 ? 's' : ''}
                  </span>
                </div>
              </div>

              {/* Formulaire URL du Serveur */}
              <form onSubmit={handleSaveUrl} className="space-y-3">
                <div>
                  <label className="block text-xs font-black text-slate-800 mb-1 flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-slate-500" />
                    Adresse du Serveur Cloud (Backend)
                  </label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Indiquez l'URL de votre serveur central (ex: <code>http://localhost:5000</code> ou <code>https://mon-erp.onrender.com</code>).
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      required
                      value={serverUrlInput}
                      onChange={(e) => setServerUrlInput(e.target.value)}
                      placeholder="http://localhost:5000"
                      className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-black text-xs rounded-xl transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                    >
                      {isSaved ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : null}
                      <span>{isSaved ? 'Enregistré' : 'Connecter'}</span>
                    </button>
                  </div>
                </div>
              </form>

              {/* Actions Rapides */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[10px] text-slate-400">
                  Dernière synchro : {syncState.lastSyncTime ? syncState.lastSyncTime.toLocaleTimeString('fr-FR') : '—'}
                </span>

                <button
                  onClick={handleForceSync}
                  className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs rounded-xl border border-indigo-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3 text-indigo-600" />
                  <span>Synchroniser Maintenant</span>
                </button>
              </div>

              {/* Message d'aide */}
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p>
                  <strong>Fonctionnement garanti :</strong> Dès que deux appareils sont connectés sur ce même serveur, toute modification sur un poste (shift, facture, stock, dépense) apparaît <strong>instantanément</strong> sur l'autre écran.
                </p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

