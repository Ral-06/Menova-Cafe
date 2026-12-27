import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent } from 'react';
import { Coffee, KeyRound, Lock } from 'lucide-react';
import { AppShell } from '@/layouts/AppShell';
import { DashboardView } from '@/modules/dashboard/DashboardView';
import { SettingsView, type SettingsTab } from '@/modules/settings/SettingsView';
import { MenuView } from '@/modules/menu/MenuView';
import { TablesView } from '@/modules/tables/TablesView';
import { PosView } from '@/modules/pos/PosView';
import { OrdersView } from '@/modules/orders/OrdersView';
import { CustomersView } from '@/modules/customers/CustomersView';
import { KitchenView } from '@/modules/kitchen/KitchenView';
import { InventoryView } from '@/modules/inventory/InventoryView';
import { PurchasesView } from '@/modules/purchases/PurchasesView';
import { SuppliersView } from '@/modules/suppliers/SuppliersView';
import { ExpensesView } from '@/modules/expenses/ExpensesView';
import { type SidebarNavId } from '@/utils/constants';
import type {
  AppSetting,
  AuthSessionState,
  CafeProfile,
  DashboardPosSummary,
  LicenseStatusInfo,
  SystemHealthInfo
} from '@/types/models';
import type { SaveCafeProfileInput, SettingUpdateItem } from '@/types/ipc';

const ReportsView = lazy(() =>
  import('@/modules/reports/ReportsView').then((m) => ({ default: m.ReportsView }))
);

export function App() {
  const [activeNav, setActiveNav] = useState<SidebarNavId>('dashboard');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('cafe');
  const [posTableId, setPosTableId] = useState<string | null>(null);
  const [posOrderId, setPosOrderId] = useState<string | null>(null);

  const [cafe, setCafe] = useState<CafeProfile | null>(null);
  const [settings, setSettings] = useState<AppSetting[]>([]);
  const [health, setHealth] = useState<SystemHealthInfo | null>(null);
  const [posSummary, setPosSummary] = useState<DashboardPosSummary | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionState | null>(null);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatusInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Login screen state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const refreshPosSummary = useCallback(async () => {
    const summaryRes = await window.menova.orders.getDashboardSummary();
    if (summaryRes.ok) {
      setPosSummary(summaryRes.data);
    }
  }, []);

  const refreshAuthAndLicense = useCallback(async () => {
    const [authRes, licRes] = await Promise.all([
      window.menova.auth.getSession(),
      window.menova.license.getStatus()
    ]);
    if (authRes.ok) {
      setAuthSession(authRes.data);
    }
    if (licRes.ok) {
      setLicenseStatus(licRes.data);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [cafeRes, settingsRes, healthRes, authRes, licRes] = await Promise.all([
        window.menova.cafe.getProfile(),
        window.menova.settings.getAll(),
        window.menova.app.getHealth(),
        window.menova.auth.getSession(),
        window.menova.license.getStatus()
      ]);

      if (!cafeRes.ok) {
        setLoadError(cafeRes.error.message);
      } else {
        setCafe(cafeRes.data);
      }

      if (settingsRes.ok) {
        setSettings(settingsRes.data);
      }
      if (healthRes.ok) {
        setHealth(healthRes.data);
      }
      if (authRes.ok) {
        setAuthSession(authRes.data);
        if (!authRes.data.hasUsers || authRes.data.authenticated) {
          const summaryRes = await window.menova.orders.getDashboardSummary();
          if (summaryRes.ok) {
            setPosSummary(summaryRes.data);
          }
        }
      }
      if (licRes.ok) {
        setLicenseStatus(licRes.data);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to communicate with local engine.';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleSelectNav = (id: SidebarNavId) => {
    setActiveNav(id);
    if (id === 'dashboard') {
      void refreshPosSummary();
    }
  };

  const handleSaveCafe = async (
    input: SaveCafeProfileInput
  ): Promise<{ ok: true } | { ok: false; message: string }> => {
    const res = await window.menova.cafe.saveProfile(input);
    if (!res.ok) {
      return { ok: false, message: res.error.message };
    }
    setCafe(res.data);
    const healthRes = await window.menova.app.getHealth();
    if (healthRes.ok) {
      setHealth(healthRes.data);
    }
    return { ok: true };
  };

  const handleSaveSettings = async (
    items: SettingUpdateItem[]
  ): Promise<{ ok: true } | { ok: false; message: string }> => {
    const res = await window.menova.settings.updateBatch({ items });
    if (!res.ok) {
      return { ok: false, message: res.error.message };
    }
    setSettings(res.data);
    return { ok: true };
  };

  const handleDataWiped = async () => {
    setSettingsTab('cafe');
    setActiveNav('settings');
    await refreshAll();
  };

  const openSettingsTab = (tab: SettingsTab) => {
    setSettingsTab(tab);
    setActiveNav('settings');
  };

  const handleStartOrderForTable = (tableId: string) => {
    setPosOrderId(null);
    setPosTableId(tableId);
    setActiveNav('pos');
  };

  const handleOpenExistingOrder = (orderId: string) => {
    setPosTableId(null);
    setPosOrderId(orderId);
    setActiveNav('pos');
  };

  const clearPosPreselection = useCallback(() => {
    setPosTableId(null);
    setPosOrderId(null);
  }, []);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await window.menova.auth.login({
        username: loginUsername.trim(),
        password: loginPassword
      });
      if (!res.ok) {
        setLoginError(res.error.message);
        return;
      }
      setLoginPassword('');
      setActiveNav('dashboard');
      await refreshAll();
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    const res = await window.menova.auth.logout();
    if (res.ok) {
      setAuthSession(res.data);
      setActiveNav('dashboard');
    }
  };

  if (!loading && authSession?.hasUsers && !authSession.authenticated) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-100 p-4 dark:bg-[#0d1321]">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-lg dark:border-slate-800 dark:bg-[#162032]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-amber-400 dark:bg-amber-500/15 dark:ring-1 dark:ring-amber-500/30">
              <Coffee className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">Menova Local Sign In</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {cafe?.isInitialized && cafe.name ? cafe.name : 'H1 Technology'}
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            {loginError ? (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-200"
              >
                {loginError}
              </div>
            ) : null}
            <div>
              <label htmlFor="login-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Username
              </label>
              <input
                id="login-username"
                type="text"
                required
                autoFocus
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>
            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>
            <button
              type="submit"
              disabled={loggingIn}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              {loggingIn ? 'Signing In...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <AppShell
      activeNav={activeNav}
      onSelectNav={handleSelectNav}
      cafe={cafe}
      authSession={authSession}
      licenseStatus={licenseStatus}
      onLogout={() => void handleLogout()}
      onOpenLicenseSettings={() => openSettingsTab('license')}
    >
      {loading ? (
        <div className="flex h-full items-center justify-center text-sm text-slate-500 dark:text-slate-400">
          Initializing Menova Local workspace...
        </div>
      ) : loadError ? (
        <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-200">
          <h2 className="font-semibold">Local Engine Error</h2>
          <p className="mt-1 text-xs">{loadError}</p>
        </div>
      ) : licenseStatus?.businessOperationsLocked &&
        !['settings', 'dashboard', 'orders', 'reports'].includes(activeNav) ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-7 text-center shadow-sm dark:border-rose-900/70 dark:bg-[#162032]">
          <KeyRound className="mx-auto h-9 w-9 text-rose-600 dark:text-rose-400" />
          <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
            Menova Local Trial / License Locked
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {licenseStatus.statusMessage} New transactions are blocked, while Historical Orders,
            Reports/CSV/PDF Export, Database Backup/Restore, and License Activation remain
            accessible.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => openSettingsTab('license')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Activate License in Settings
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('reports')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1b263b] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              Reports &amp; Export
            </button>
            <button
              type="button"
              onClick={() => openSettingsTab('backups')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1b263b] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              Backup &amp; Restore
            </button>
          </div>
        </div>
      ) : activeNav === 'dashboard' ? (
        <DashboardView
          cafe={cafe}
          settings={settings}
          health={health}
          posSummary={posSummary}
          onNavigate={handleSelectNav}
          onOpenSettingsTab={openSettingsTab}
        />
      ) : activeNav === 'pos' ? (
        <PosView
          cafe={cafe}
          settings={settings}
          initialTableId={posTableId}
          initialOrderId={posOrderId}
          onOrderCompletedOrSaved={() => void refreshPosSummary()}
          onClearPreselection={clearPosPreselection}
        />
      ) : activeNav === 'orders' ? (
        <OrdersView cafe={cafe} onOpenInPos={handleOpenExistingOrder} />
      ) : activeNav === 'tables' ? (
        <TablesView
          onStartOrderForTable={handleStartOrderForTable}
          onOpenExistingOrder={handleOpenExistingOrder}
        />
      ) : activeNav === 'kitchen' ? (
        <KitchenView cafe={cafe} />
      ) : activeNav === 'menu' ? (
        <MenuView />
      ) : activeNav === 'inventory' ? (
        <InventoryView />
      ) : activeNav === 'purchases' ? (
        <PurchasesView />
      ) : activeNav === 'suppliers' ? (
        <SuppliersView />
      ) : activeNav === 'customers' ? (
        <CustomersView />
      ) : activeNav === 'expenses' ? (
        <ExpensesView />
      ) : activeNav === 'reports' ? (
        <Suspense
          fallback={
            <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
              Loading analytics &amp; reports...
            </div>
          }
        >
          <ReportsView />
        </Suspense>
      ) : (
        <SettingsView
          activeTab={settingsTab}
          onSelectTab={setSettingsTab}
          cafe={cafe}
          settings={settings}
          health={health}
          authSession={authSession}
          licenseStatus={licenseStatus}
          onSaveCafe={handleSaveCafe}
          onSaveSettings={handleSaveSettings}
          onAuthUpdated={() => void refreshAuthAndLicense()}
          onLicenseUpdated={() => void refreshAuthAndLicense()}
          onDatabaseRestored={() => void refreshAll()}
          onDataWiped={handleDataWiped}
        />
      )}
    </AppShell>
  );
}
