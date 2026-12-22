import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, seedInitialDataIfEmpty } from './db/database';
import { UserRole, User } from './types';
import { Header } from './components/layout/Header';
import { Sidebar, ModuleTab } from './components/layout/Sidebar';
import { OfflineBanner } from './components/layout/OfflineBanner';
import { LoginScreen } from './components/auth/LoginScreen';
import { useTheme } from './context/ThemeContext';
import { Factory, Bell, Boxes, CheckCircle2 } from 'lucide-react';

// Les 5 Grands Modules Clés de l'Unité de Production d'Alvéoles
import { ExecutiveDashboard } from './modules/dashboard/ExecutiveDashboard';
import { ProductiviteModule } from './modules/production/ProductiviteModule';
import { StockMatieresPremieresAdditifsModule } from './modules/stock/StockMatieresPremieresAdditifsModule';
import { StockProduitsFinisModule } from './modules/stock/StockProduitsFinisModule';
import { InventaireModule } from './modules/inventory/InventaireModule';
import { GestionCommercialeModule } from './modules/commercial/GestionCommercialeModule';
import { ComptabiliteFinanciereModule } from './modules/finances/ComptabiliteFinanciereModule';
import { AuditLogModule } from './modules/audit/AuditLogModule';
import { CahierDesChargesModule } from './modules/cahier_charges/CahierDesChargesModule';
import { GestionCollaborateursModule } from './modules/users/GestionCollaborateursModule';
import { ParametresSystemeModule } from './modules/settings/ParametresSystemeModule';
import { NotificationsAnnoncesModule } from './modules/notifications/NotificationsAnnoncesModule';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { DemandeBesoinsModal } from './components/common/DemandeBesoinsModal';
import { cloudSyncService } from './services/syncService';

// Définition stricte des accès par rôle — Matrice approuvée BS Alvéoles
const ROLE_ALLOWED_TABS: Record<UserRole, ModuleTab[]> = {
  DIRECTEUR_USINE: ['dashboard', 'notifications', 'stock', 'productivite', 'produits_finis', 'commercial', 'finances', 'inventaire', 'cahier_charges', 'users', 'parametres', 'audit_logs'],
  SUPER_ADMIN: ['dashboard', 'notifications', 'stock', 'productivite', 'produits_finis', 'commercial', 'finances', 'inventaire', 'cahier_charges', 'users', 'parametres', 'audit_logs'],
  // Chef de production : uniquement son périmètre ligne Shuliy + annonces
  RESPONSABLE_PRODUCTION: ['productivite', 'notifications', 'produits_finis', 'cahier_charges'],
  // Gestionnaire stock : matières + PF + inventaire + annonces
  RESPONSABLE_STOCK: ['stock', 'notifications', 'produits_finis', 'inventaire', 'cahier_charges'],
  // Agent commercial : saisie commandes + consultation stocks PF + annonces
  COMMERCIAL: ['commercial', 'notifications', 'produits_finis'],
  // Responsable commercial : full commercial + consultation stocks + normes + annonces
  RESPONSABLE_COMMERCIAL: ['commercial', 'notifications', 'produits_finis', 'stock', 'cahier_charges'],
  // Comptable : finance full + factures commerciales (lecture) + inventaire valorisé + dashboard KPIs + annonces
  COMPTABLE: ['dashboard', 'notifications', 'finances', 'commercial', 'inventaire'],
  // Auditeur/contrôleur : lecture totale tous modules + annonces
  CONTROLEUR_AUDITEUR: ['dashboard', 'notifications', 'audit_logs', 'stock', 'productivite', 'produits_finis', 'commercial', 'finances', 'inventaire', 'cahier_charges'],
  // Assistante : valide les expressions de besoins production + hub annonces
  ASSISTANTE: ['stock', 'notifications', 'cahier_charges'],
  // Magasinier : consulte les demandes validées et sort les matières + hub annonces
  MAGASINIER: ['stock', 'notifications'],
};


const ROLE_DEFAULT_TABS: Record<UserRole, ModuleTab> = {
  DIRECTEUR_USINE: 'dashboard',
  SUPER_ADMIN: 'dashboard',
  RESPONSABLE_PRODUCTION: 'productivite',
  RESPONSABLE_STOCK: 'stock',
  COMMERCIAL: 'commercial',
  RESPONSABLE_COMMERCIAL: 'commercial',
  COMPTABLE: 'finances',
  CONTROLEUR_AUDITEUR: 'dashboard',
  ASSISTANTE: 'stock',  // Atterrit sur le module Stock → onglet Workflow Besoins par défaut
  MAGASINIER: 'stock',  // Idem
};

export function App() {
  const { currentTheme } = useTheme();

  // null = non connecté → affiche le login
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentRole, setCurrentRole] = useState<UserRole>('DIRECTEUR_USINE');
  const [activeTab, setActiveTab] = useState<ModuleTab>('dashboard');
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showDemandesModal, setShowDemandesModal] = useState(false);

  // Données Dexie réactives
  const notifications = useLiveQuery(() => db.notifications.toArray()) || [];
  const auditLogs = useLiveQuery(() => db.auditLogs.orderBy('timestamp').reverse().toArray()) || [];
  const materialExitRequests = useLiveQuery(() => db.materialExitRequests.toArray()) || [];
  const nbDemandesEnAttenteAssistante = materialExitRequests.filter(r => r.statut === 'EN_ATTENTE_AUTORISATION' || r.statut === 'EN_ATTENTE_VALIDATION_ASSISTANTE').length;
  const nbDemandesPretesDestockageMagasinier = materialExitRequests.filter(r => r.statut === 'VALIDEE_ASSISTANTE').length;

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initialiser les données de l'unité de production si la base est neuve
    seedInitialDataIfEmpty();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Scroll vers le haut à chaque changement d'onglet
  useEffect(() => {
    const mainEl = document.getElementById('main-content-scroll');
    if (mainEl) {
      mainEl.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeTab]);

  // ── Connexion réussie : oriente directement vers le module du rôle ──
  const handleLoginSuccess = (user: User) => {
    setCurrentUser(user);
    setCurrentRole(user.role);
    const defaultTab = ROLE_DEFAULT_TABS[user.role] || 'dashboard';
    setActiveTab(defaultTab);
  };

  // ── Déconnexion → retour à l'écran de login ──────────────────────
  const handleLogout = () => {
    cloudSyncService.clearAuthToken();
    setCurrentUser(null);
    setIsMobileMenuOpen(false);
  };

  const handleRoleChange = (role: UserRole) => {
    setCurrentRole(role);
    // Vérifie si le nouvel onglet est autorisé pour ce rôle
    const allowed = ROLE_ALLOWED_TABS[role] || [];
    if (!allowed.includes(activeTab)) {
      setActiveTab(ROLE_DEFAULT_TABS[role] || 'dashboard');
    }
  };

  // ══════════════════════════════════════════════════════════════════
  // Écran de connexion (fond fixe, propre et adéquat)
  // ══════════════════════════════════════════════════════════════════
  if (!currentUser) {
    return (
      <div className="min-h-screen w-screen flex flex-col items-center justify-center p-4 bg-gradient-to-br from-[#0a1628] via-[#10243e] to-[#0d1d32] relative overflow-hidden">
        {/* Halos lumineux d'ambiance bleu & doré */}
        <div
          className="absolute -top-32 -left-32 w-[600px] h-[600px] pointer-events-none rounded-full blur-[140px] opacity-40 -z-0"
          style={{
            background: 'radial-gradient(circle, #1E3A5F 0%, transparent 70%)'
          }}
        />
        <div
          className="absolute -bottom-32 -right-32 w-[600px] h-[600px] pointer-events-none rounded-full blur-[140px] opacity-25 -z-0"
          style={{
            background: 'radial-gradient(circle, #C49B66 0%, transparent 70%)'
          }}
        />
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] pointer-events-none rounded-full blur-[180px] opacity-25 -z-0"
          style={{
            background: 'radial-gradient(circle, #1E3A5F 20%, transparent 75%)'
          }}
        />

        {/* Trame subtile en pointillés */}
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.07] -z-0"
          style={{
            backgroundImage: `radial-gradient(rgba(255, 255, 255, 0.6) 1px, transparent 1px)`,
            backgroundSize: '24px 24px'
          }}
        />

        {/* Formulaire de connexion épuré et centré */}
        <div className="relative z-10 w-full max-w-md">
          <LoginScreen onLoginSuccess={handleLoginSuccess} />
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════
  // Application ERP Interne (authentifié avec contrôle d'accès strict)
  // ══════════════════════════════════════════════════════════════════
  const allowedTabs = ROLE_ALLOWED_TABS[currentRole] || [];
  const isCurrentTabAllowed = allowedTabs.includes(activeTab);
  // Utilisateur effectif tenant compte du sélecteur de vue (Directeur / Super Admin)
  const effectiveUser: User = { ...currentUser, role: currentRole };



  return (
    <div
      className={`h-[100dvh] w-screen overflow-hidden ${currentTheme.bgApp} text-slate-800 flex flex-col font-sans transition-colors duration-300`}
      style={{ '--theme-primary': currentTheme.hex } as React.CSSProperties}
    >
      <OfflineBanner isOnline={isOnline} pendingCount={0} />

      <Header
        currentUser={currentUser}
        currentRole={currentRole}
        onRoleChange={handleRoleChange}
        onLogout={handleLogout}
        isOnline={isOnline}
        pendingSyncCount={0}
        notifications={notifications}
        onRefreshData={() => { }}
        onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        onNavigateToAnnouncements={() => setActiveTab('notifications')}
      />

      <div className="flex flex-1 overflow-hidden h-[calc(100dvh-3.5rem)] sm:h-[calc(100dvh-4rem)]">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          userRole={currentRole}
          isOpen={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
        />

        <main
          id="main-content-scroll"
          className="flex-1 p-3 sm:p-4 md:p-6 lg:p-8 overflow-y-auto overscroll-contain h-full max-w-7xl mx-auto w-full pb-24 md:pb-16 transition-all duration-200"
        >

          {/* ═══ BANNIÈRE WORKFLOW EN TEMPS RÉEL (ASSISTANTE & MAGASINIER) ═══ */}
          {currentRole === 'ASSISTANTE' && nbDemandesEnAttenteAssistante > 0 && (
            <div className="mb-4 bg-gradient-to-r from-amber-600 via-amber-700 to-amber-800 text-white p-3.5 px-4 rounded-2xl shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn border border-amber-400/40">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4 text-white animate-bounce" />
                </div>
                <div>
                  <div className="font-black text-xs">
                    Validation Requise : {nbDemandesEnAttenteAssistante} expression(s) de besoins en attente
                  </div>
                  <div className="text-[11px] text-amber-100">
                    Le Chef de Production a émis des besoins matières. Vérifiez les détails et validez directement ici.
                  </div>
                </div>
              </div>
              <button
                onClick={() => setShowDemandesModal(true)}
                className="px-3.5 py-2 rounded-xl bg-white text-amber-950 font-black text-xs hover:bg-amber-50 shrink-0 cursor-pointer shadow-sm transition-all active:scale-95"
              >
                👁️ Voir détails & Valider
              </button>
            </div>
          )}

          {currentRole === 'MAGASINIER' && (nbDemandesPretesDestockageMagasinier > 0 || nbDemandesEnAttenteAssistante > 0) && (
            <div className={`mb-4 text-white p-3.5 px-4 rounded-2xl shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn border ${
              nbDemandesPretesDestockageMagasinier > 0
                ? 'bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-800 border-blue-400/40'
                : 'bg-gradient-to-r from-slate-800 via-slate-900 to-slate-800 border-slate-600/50'
            }`}>
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  <Boxes className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="font-black text-xs">
                    {nbDemandesPretesDestockageMagasinier > 0
                      ? `Sortie Autorisée : ${nbDemandesPretesDestockageMagasinier} bon(s) validé(s) par l'Assistante`
                      : `Information Magasin : ${nbDemandesEnAttenteAssistante} demande(s) en attente de validation Assistante`}
                  </div>
                  <div className="text-[11px] text-slate-200">
                    {nbDemandesPretesDestockageMagasinier > 0
                      ? "L'Assistante a validé la sortie. Consultez les détails et confirmez la livraison au Chef de Production."
                      : "Consultez les détails et le statut en direct. Attendez la validation de l'Assistante avant de livrer."}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setShowDemandesModal(true)}
                className="px-3.5 py-2 rounded-xl bg-white text-slate-950 font-black text-xs hover:bg-slate-100 shrink-0 cursor-pointer shadow-sm transition-all active:scale-95"
              >
                {nbDemandesPretesDestockageMagasinier > 0 ? '📦 Détails & Confirmer Livraison' : '👁️ Voir détails & Statut'}
              </button>
            </div>
          )}

          {!isCurrentTabAllowed ? (
            <div className="bg-white rounded-3xl p-8 border border-slate-200 text-center max-w-md mx-auto mt-12 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3">
                <Factory className="w-6 h-6" />
              </div>
              <h2 className="text-base font-black text-slate-900">Accès Restreint</h2>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                Votre profil ({currentUser.role}) n'a pas accès à ce module selon les règles de sécurité de l'usine.
              </p>
              <button
                onClick={() => setActiveTab(ROLE_DEFAULT_TABS[currentRole] || 'dashboard')}
                className={`px-4 py-2 rounded-xl bg-gradient-to-r ${currentTheme.gradient} text-white font-bold text-xs shadow-md`}
              >
                Retour à mon espace
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <ExecutiveDashboard onNavigateTab={setActiveTab} currentUser={effectiveUser} />
              )}
              {activeTab === 'notifications' && (
                <NotificationsAnnoncesModule currentUser={effectiveUser} onNavigateTab={setActiveTab} />
              )}
              {activeTab === 'stock' && (
                <StockMatieresPremieresAdditifsModule currentUser={effectiveUser} />
              )}
              {activeTab === 'productivite' && (
                <ProductiviteModule currentUser={effectiveUser} />
              )}
              {activeTab === 'produits_finis' && (
                <StockProduitsFinisModule currentUser={effectiveUser} />
              )}
              {activeTab === 'commercial' && (
                <GestionCommercialeModule currentUser={effectiveUser} />
              )}
              {activeTab === 'finances' && (
                <ComptabiliteFinanciereModule currentUser={effectiveUser} />
              )}
              {activeTab === 'inventaire' && (
                <InventaireModule currentUser={effectiveUser} />
              )}
              {activeTab === 'audit_logs' && (
                <AuditLogModule auditLogs={auditLogs} />
              )}
              {activeTab === 'cahier_charges' && (
                <CahierDesChargesModule />
              )}
              {activeTab === 'users' && (
                <GestionCollaborateursModule currentUser={effectiveUser} />
              )}
              {activeTab === 'parametres' && (
                <ParametresSystemeModule currentUser={effectiveUser} />
              )}
            </>

          )}
        </main>
      </div>

      {/* Barre de navigation mobile ancrée en bas */}
      <MobileBottomNav
        activeTab={activeTab}
        allowedTabs={allowedTabs}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setIsMobileMenuOpen(false);
        }}
        onToggleMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        isMenuOpen={isMobileMenuOpen}
      />

      {/* Modal Direct de Vérification / Livraison des Demandes (Sans quitter la page) */}
      <DemandeBesoinsModal
        isOpen={showDemandesModal}
        onClose={() => setShowDemandesModal(false)}
        currentUser={effectiveUser}
      />
    </div>
  );
}

export default App;
