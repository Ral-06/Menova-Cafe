import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Database,
  FileText,
  FolderOpen,
  HardDriveDownload,
  Info,
  KeyRound,
  Monitor,
  Moon,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Store,
  Sun,
  SunMoon,
  Trash2,
  Upload,
  UserPlus,
  Users
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTheme } from '@/theme/ThemeProvider';
import type {
  AppSetting,
  AuthSessionState,
  BackupFileInfo,
  CafeProfile,
  LicenseStatusInfo,
  LogEntry,
  PermissionKey,
  RoleName,
  SystemHealthInfo,
  SystemPrinterInfo,
  ThemePreference,
  UserAccount
} from '@/types/models';
import type { SaveCafeProfileInput, SettingUpdateItem } from '@/types/ipc';
import { APP_META } from '@/utils/constants';

export type SettingsTab =
  | 'cafe'
  | 'business'
  | 'receipt'
  | 'appearance'
  | 'users'
  | 'backups'
  | 'license'
  | 'diagnostics'
  | 'about';

const TABS: Array<{ id: SettingsTab; label: string; icon: typeof Store }> = [
  { id: 'cafe', label: 'Café Profile', icon: Store },
  { id: 'business', label: 'Business & Tax', icon: Sliders },
  { id: 'receipt', label: 'Receipt Defaults', icon: Printer },
  { id: 'appearance', label: 'Appearance', icon: SunMoon },
  { id: 'users', label: 'Users & Security', icon: Users },
  { id: 'backups', label: 'Backup & Restore', icon: HardDriveDownload },
  { id: 'license', label: 'Licensing', icon: KeyRound },
  { id: 'diagnostics', label: 'System & Logs', icon: Database },
  { id: 'about', label: 'About', icon: Info }
];

function getSettingValue(settings: AppSetting[], key: string, fallback: string): string {
  return settings.find((s) => s.key === key)?.value ?? fallback;
}

export function SettingsView({
  activeTab,
  onSelectTab,
  cafe,
  settings,
  health,
  authSession,
  licenseStatus,
  onSaveCafe,
  onSaveSettings,
  onAuthUpdated,
  onLicenseUpdated,
  onDatabaseRestored,
  onDataWiped
}: {
  activeTab: SettingsTab;
  onSelectTab: (tab: SettingsTab) => void;
  cafe: CafeProfile | null;
  settings: AppSetting[];
  health: SystemHealthInfo | null;
  authSession?: AuthSessionState | null;
  licenseStatus?: LicenseStatusInfo | null;
  onSaveCafe: (input: SaveCafeProfileInput) => Promise<{ ok: true } | { ok: false; message: string }>;
  onSaveSettings: (
    items: SettingUpdateItem[]
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  onAuthUpdated?: () => Promise<void> | void;
  onLicenseUpdated?: () => Promise<void> | void;
  onDatabaseRestored?: () => Promise<void> | void;
  onDataWiped?: () => Promise<void> | void;
}) {
  const {
    preference: themePreference,
    resolvedTheme,
    systemPrefersDark,
    setThemePreference
  } = useTheme();

  // Café Profile state
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [receiptHeader, setReceiptHeader] = useState('');
  const [receiptFooter, setReceiptFooter] = useState('Thank you for visiting!');

  // Business & Tax state
  const [dateFormat, setDateFormat] = useState('DD/MM/YYYY');
  const [timeFormat, setTimeFormat] = useState('12h');
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxLabel, setTaxLabel] = useState('GST');
  const [taxRatePercent, setTaxRatePercent] = useState('0');

  // Receipt settings state
  const [paperWidthMm, setPaperWidthMm] = useState('80');
  const [showPhone, setShowPhone] = useState(true);
  const [showAddress, setShowAddress] = useState(true);
  const [showGstin, setShowGstin] = useState(false);
  const [printerName, setPrinterName] = useState('');
  const [silentPrint, setSilentPrint] = useState(false);
  const [printersList, setPrintersList] = useState<SystemPrinterInfo[]>([]);

  // Feedback & Logs
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Users & Security state
  const [usersList, setUsersList] = useState<UserAccount[]>([]);
  const [rolePerms, setRolePerms] = useState<Record<RoleName, PermissionKey[]> | null>(null);
  const [setupUsername, setSetupUsername] = useState('owner');
  const [setupFullName, setSetupFullName] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [userFormOpen, setUserFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [uUsername, setUUsername] = useState('');
  const [uFullName, setUFullName] = useState('');
  const [uRole, setURole] = useState<RoleName>('cashier');
  const [uPassword, setUPassword] = useState('');
  const [uActive, setUActive] = useState(true);

  // Backup & Restore state
  const [backupsList, setBackupsList] = useState<BackupFileInfo[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [autoDailyBackup, setAutoDailyBackup] = useState(true);
  const [backupRetentionDays, setBackupRetentionDays] = useState('14');
  const [backupDestDir, setBackupDestDir] = useState('');
  const [restoreConfirmTarget, setRestoreConfirmTarget] = useState<BackupFileInfo | null>(null);
  const [restoreConfirmText, setRestoreConfirmText] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [wipeConfirmOpen, setWipeConfirmOpen] = useState(false);
  const [wipeConsent, setWipeConsent] = useState(false);
  const [wipeConfirmText, setWipeConfirmText] = useState('');
  const [wiping, setWiping] = useState(false);

  // Licensing state
  const [licenseInput, setLicenseInput] = useState('');
  const [activatingLicense, setActivatingLicense] = useState(false);
  const [fpCopied, setFpCopied] = useState(false);

  useEffect(() => {
    if (!cafe) return;
    setName(cafe.name);
    setTagline(cafe.tagline);
    setAddress(cafe.address);
    setCity(cafe.city);
    setStateName(cafe.state);
    setPostalCode(cafe.postalCode);
    setPhone(cafe.phone);
    setEmail(cafe.email);
    setGstin(cafe.gstin);
    setLogoDataUrl(cafe.logoDataUrl);
    setReceiptHeader(cafe.receiptHeader);
    setReceiptFooter(cafe.receiptFooter || 'Thank you for visiting!');
  }, [cafe]);

  useEffect(() => {
    setDateFormat(getSettingValue(settings, 'business.date_format', 'DD/MM/YYYY'));
    setTimeFormat(getSettingValue(settings, 'business.time_format', '12h'));
    setAllowNegativeStock(
      getSettingValue(settings, 'business.allow_negative_stock', 'false') === 'true'
    );
    setTaxEnabled(getSettingValue(settings, 'tax.enabled', 'false') === 'true');
    setTaxLabel(getSettingValue(settings, 'tax.label', 'GST'));
    const bps = Number(getSettingValue(settings, 'tax.default_rate_bps', '0'));
    setTaxRatePercent(Number.isFinite(bps) ? (bps / 100).toString() : '0');

    setPaperWidthMm(getSettingValue(settings, 'receipt.paper_width_mm', '80'));
    setShowPhone(getSettingValue(settings, 'receipt.show_phone', 'true') === 'true');
    setShowAddress(getSettingValue(settings, 'receipt.show_address', 'true') === 'true');
    setShowGstin(getSettingValue(settings, 'receipt.show_gstin', 'false') === 'true');
    setPrinterName(getSettingValue(settings, 'receipt.printer_name', ''));
    setSilentPrint(getSettingValue(settings, 'receipt.silent_print', 'false') === 'true');

    setAutoDailyBackup(getSettingValue(settings, 'backup.auto_daily_enabled', 'true') === 'true');
    setBackupRetentionDays(getSettingValue(settings, 'backup.retention_days', '14'));
    setBackupDestDir(getSettingValue(settings, 'backup.destination_dir', ''));
  }, [settings]);

  const loadRecentLogs = async () => {
    setLoadingLogs(true);
    try {
      const res = await window.menova.logs.getRecent(100);
      if (res.ok) {
        setLogs(res.data);
      }
    } finally {
      setLoadingLogs(false);
    }
  };

  const loadUsersAndRoles = async () => {
    const [uRes, rRes] = await Promise.all([
      window.menova.auth.listUsers(),
      window.menova.auth.getRolePermissions()
    ]);
    if (uRes.ok) setUsersList(uRes.data);
    if (rRes.ok) setRolePerms(rRes.data);
  };

  const loadBackups = async () => {
    setLoadingBackups(true);
    try {
      const res = await window.menova.backups.list();
      if (res.ok) setBackupsList(res.data);
    } finally {
      setLoadingBackups(false);
    }
  };

  const loadPrinters = async () => {
    const res = await window.menova.printing.listPrinters();
    if (res.ok) setPrintersList(res.data);
  };

  useEffect(() => {
    if (activeTab === 'diagnostics') {
      void loadRecentLogs();
    } else if (activeTab === 'users' && authSession?.hasUsers) {
      void loadUsersAndRoles();
    } else if (activeTab === 'backups') {
      void loadBackups();
    } else if (activeTab === 'receipt') {
      void loadPrinters();
    }
  }, [activeTab, authSession?.hasUsers]);

  const handleSetupOwnerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (setupPassword !== setupConfirm) {
      setFeedback({ type: 'error', text: 'Owner password and confirmation do not match.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await window.menova.auth.setupOwner({
        username: setupUsername.trim(),
        fullName: setupFullName.trim(),
        password: setupPassword
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setSetupPassword('');
      setSetupConfirm('');
      setFeedback({
        type: 'success',
        text: `Owner account "${res.data.currentUser?.username}" created and signed in.`
      });
      await onAuthUpdated?.();
      await loadUsersAndRoles();
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await window.menova.auth.changePassword({
        currentPassword: curPwd,
        newPassword: newPwd
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setCurPwd('');
      setNewPwd('');
      setFeedback({ type: 'success', text: 'Password updated successfully.' });
    } finally {
      setSaving(false);
    }
  };

  const openUserModal = (user?: UserAccount) => {
    setFeedback(null);
    if (user) {
      setEditingUser(user);
      setUUsername(user.username);
      setUFullName(user.fullName);
      setURole(user.role);
      setUPassword('');
      setUActive(user.isActive);
    } else {
      setEditingUser(null);
      setUUsername('');
      setUFullName('');
      setURole('cashier');
      setUPassword('');
      setUActive(true);
    }
    setUserFormOpen(true);
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await window.menova.auth.saveUser({
        id: editingUser?.id,
        username: uUsername.trim(),
        fullName: uFullName.trim(),
        role: uRole,
        password: uPassword.trim() ? uPassword : undefined,
        isActive: uActive
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setUserFormOpen(false);
      setFeedback({ type: 'success', text: `Saved user account "${res.data.username}".` });
      await loadUsersAndRoles();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBackupConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const days = Number.parseInt(backupRetentionDays, 10);
    const result = await onSaveSettings([
      {
        key: 'backup.auto_daily_enabled',
        value: autoDailyBackup ? 'true' : 'false',
        category: 'backup'
      },
      {
        key: 'backup.retention_days',
        value: String(Number.isInteger(days) && days >= 1 ? days : 14),
        category: 'backup'
      },
      {
        key: 'backup.destination_dir',
        value: backupDestDir.trim(),
        category: 'backup'
      }
    ]);
    setSaving(false);
    if (result.ok) {
      setFeedback({ type: 'success', text: 'Backup settings saved.' });
      await loadBackups();
    } else {
      setFeedback({ type: 'error', text: result.message });
    }
  };

  const handleChooseBackupFolder = async () => {
    const res = await window.menova.backups.chooseFolder();
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    if (!res.data.cancelled && res.data.folderPath) {
      setBackupDestDir(res.data.folderPath);
      const saveRes = await onSaveSettings([
        { key: 'backup.destination_dir', value: res.data.folderPath, category: 'backup' }
      ]);
      if (saveRes.ok) {
        setFeedback({
          type: 'success',
          text: `Backup destination set to ${res.data.folderPath}`
        });
        await loadBackups();
      }
    }
  };

  const handleCreateBackup = async (kind: 'manual' | 'pre_update') => {
    setSaving(true);
    try {
      const res = await window.menova.backups.create({
        kind,
        destinationDir: backupDestDir.trim() || undefined
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setFeedback({
        type: 'success',
        text: `Verified backup created: ${res.data.fileName} (${Math.round(
          res.data.sizeBytes / 1024
        )} KB).`
      });
      await loadBackups();
    } finally {
      setSaving(false);
    }
  };

  const handleChooseRestoreFile = async () => {
    setFeedback(null);
    const res = await window.menova.backups.chooseRestoreFile();
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    if (res.data.cancelled || !res.data.file) return;
    const candidate = res.data.file;
    if (!candidate.integrityOk || !candidate.schemaCompatible) {
      setFeedback({
        type: 'error',
        text: `Cannot restore ${candidate.fileName}: ${
          candidate.incompatibilityReason ?? 'Integrity or schema compatibility check failed.'
        }`
      });
      return;
    }
    setRestoreConfirmText('');
    setRestoreConfirmTarget(candidate);
  };

  const handleConfirmRestore = async () => {
    if (!restoreConfirmTarget) return;
    setRestoring(true);
    try {
      const res = await window.menova.backups.restore(restoreConfirmTarget.filePath);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setRestoreConfirmTarget(null);
      setFeedback({
        type: 'success',
        text: `Database restored from ${restoreConfirmTarget.fileName}. Safety snapshot saved at ${res.data.safetyBackupPath}.`
      });
      await onDatabaseRestored?.();
      await loadBackups();
    } finally {
      setRestoring(false);
    }
  };

  const handleWipeBusinessData = async () => {
    setWiping(true);
    try {
      const res = await window.menova.settings.wipeBusinessData();
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setWipeConfirmOpen(false);
      setWipeConsent(false);
      setWipeConfirmText('');
      setFeedback({
        type: 'success',
        text: 'Business and setup data cleared. Your license and backup files were preserved.'
      });
      await onDataWiped?.();
    } finally {
      setWiping(false);
    }
  };

  const handleActivateLicense = async (e: FormEvent) => {
    e.preventDefault();
    setActivatingLicense(true);
    setFeedback(null);
    try {
      const res = await window.menova.license.activate(licenseInput);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setLicenseInput('');
      setFeedback({
        type: 'success',
        text: `License activated cleanly (${res.data.statusMessage}).`
      });
      await onLicenseUpdated?.();
    } finally {
      setActivatingLicense(false);
    }
  };

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFeedback({ type: 'error', text: 'Logo must be a PNG, JPEG, or WebP image.' });
      return;
    }
    if (file.size > 500 * 1024) {
      setFeedback({ type: 'error', text: 'Logo file must be 500 KB or smaller.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        setFeedback(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCafeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const result = await onSaveCafe({
      name,
      tagline,
      address,
      city,
      state: stateName,
      postalCode,
      phone,
      email,
      gstin,
      logoDataUrl,
      currencyCode: 'INR',
      currencySymbol: '₹',
      timezone: 'Asia/Kolkata',
      receiptHeader,
      receiptFooter
    });
    setSaving(false);
    if (result.ok) {
      setFeedback({ type: 'success', text: 'Café profile saved to local SQLite database.' });
    } else {
      setFeedback({ type: 'error', text: result.message });
    }
  };

  const handleBusinessSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedRate = Number(taxRatePercent);
    if (Number.isNaN(parsedRate) || parsedRate < 0 || parsedRate > 50) {
      setFeedback({ type: 'error', text: 'Tax rate must be between 0% and 50%.' });
      return;
    }
    const rateBps = Math.round(parsedRate * 100);

    setSaving(true);
    setFeedback(null);
    const result = await onSaveSettings([
      { key: 'business.date_format', value: dateFormat, category: 'business' },
      { key: 'business.time_format', value: timeFormat, category: 'business' },
      {
        key: 'business.allow_negative_stock',
        value: allowNegativeStock ? 'true' : 'false',
        category: 'business'
      },
      { key: 'tax.enabled', value: taxEnabled ? 'true' : 'false', category: 'tax' },
      { key: 'tax.label', value: taxLabel.trim() || 'GST', category: 'tax' },
      { key: 'tax.default_rate_bps', value: String(rateBps), category: 'tax' }
    ]);
    setSaving(false);
    if (result.ok) {
      setFeedback({ type: 'success', text: 'Business and tax settings saved.' });
    } else {
      setFeedback({ type: 'error', text: result.message });
    }
  };

  const handleReceiptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const settingsResult = await onSaveSettings([
      { key: 'receipt.paper_width_mm', value: paperWidthMm, category: 'receipt' },
      { key: 'receipt.show_phone', value: showPhone ? 'true' : 'false', category: 'receipt' },
      { key: 'receipt.show_address', value: showAddress ? 'true' : 'false', category: 'receipt' },
      { key: 'receipt.show_gstin', value: showGstin ? 'true' : 'false', category: 'receipt' },
      { key: 'receipt.printer_name', value: printerName, category: 'receipt' },
      { key: 'receipt.silent_print', value: silentPrint ? 'true' : 'false', category: 'receipt' }
    ]);

    let cafeOk = true;
    let cafeError = '';
    if (cafe?.isInitialized) {
      const cafeRes = await onSaveCafe({
        name: cafe.name,
        tagline: cafe.tagline,
        address: cafe.address,
        city: cafe.city,
        state: cafe.state,
        postalCode: cafe.postalCode,
        phone: cafe.phone,
        email: cafe.email,
        gstin: cafe.gstin,
        logoDataUrl: cafe.logoDataUrl,
        currencyCode: 'INR',
        currencySymbol: '₹',
        timezone: 'Asia/Kolkata',
        receiptHeader,
        receiptFooter
      });
      if (!cafeRes.ok) {
        cafeOk = false;
        cafeError = cafeRes.message;
      }
    }

    setSaving(false);
    if (settingsResult.ok && cafeOk) {
      setFeedback({ type: 'success', text: 'Receipt layout defaults saved.' });
    } else {
      setFeedback({
        type: 'error',
        text: !settingsResult.ok ? settingsResult.message : cafeError
      });
    }
  };

  const previewAddress = useMemo(
    () => [address, city, stateName, postalCode].filter(Boolean).join(', '),
    [address, city, stateName, postalCode]
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Sub-tabs */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] p-1.5"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              type="button"
              onClick={() => {
                setFeedback(null);
                onSelectTab(tab.id);
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c] hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Feedback Banner */}
      {feedback ? (
        <div
          role="status"
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {/* TAB 1: CAFÉ PROFILE */}
      {activeTab === 'cafe' ? (
        <Card>
          <CardHeader
            title="Café Identity & Local Profile"
            description="Required for initializing your Menova Local workstation and formatting bills."
            action={
              <StatusBadge tone={cafe?.isInitialized ? 'success' : 'warning'}>
                {cafe?.isInitialized ? 'Initialized' : 'Setup Required'}
              </StatusBadge>
            }
          />
          <CardBody>
            <form onSubmit={handleCafeSubmit} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cafe-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Café Name <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <input
                    id="cafe-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aroma House Café"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="cafe-tagline" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Tagline / Subtitle
                  </label>
                  <input
                    id="cafe-tagline"
                    type="text"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="e.g. Fresh Brews & Artisanal Bakes"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="cafe-address" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Street Address <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <input
                    id="cafe-address"
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Shop No. 12, Main Market Road"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="cafe-city" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    City
                  </label>
                  <input
                    id="cafe-city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Jaipur"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="cafe-state" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      State
                    </label>
                    <input
                      id="cafe-state"
                      type="text"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Rajasthan"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cafe-postal" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      PIN Code
                    </label>
                    <input
                      id="cafe-postal"
                      type="text"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="302001"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="cafe-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Phone Number <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <input
                    id="cafe-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="cafe-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email
                  </label>
                  <input
                    id="cafe-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contact@yourcafe.in"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="cafe-gstin" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Optional GSTIN (Display Only)
                  </label>
                  <input
                    id="cafe-gstin"
                    type="text"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    placeholder="08ABCDE1234F1Z5"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm uppercase text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Currency & Timezone (Locked for India Release)
                  </label>
                  <div className="mt-1.5 flex h-[38px] items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] px-3 text-xs font-medium text-slate-600 dark:text-slate-400">
                    INR (₹) · Asia/Kolkata (IST)
                  </div>
                </div>
              </div>

              {/* Logo Picker */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    {logoDataUrl ? (
                      <img
                        src={logoDataUrl}
                        alt="Café logo preview"
                        className="h-16 w-16 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] object-contain p-1"
                      />
                    ) : (
                      <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] text-[11px] text-slate-400 dark:text-slate-500">
                        No Logo
                      </div>
                    )}
                    <div>
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Café Logo</p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        PNG, JPEG, or WebP up to 500 KB. Stored offline in SQLite.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Logo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoUpload}
                        className="sr-only"
                      />
                    </label>
                    {logoDataUrl ? (
                      <button
                        type="button"
                        onClick={() => setLogoDataUrl(null)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save Café Profile'}
                </button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {/* TAB 2: BUSINESS & TAX */}
      {activeTab === 'business' ? (
        <Card>
          <CardHeader
            title="Business, Inventory & Optional Tax Settings"
            description="Persisted across restarts in the SQLite settings table."
          />
          <CardBody>
            <form onSubmit={handleBusinessSubmit} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="date-format" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Date Format
                  </label>
                  <select
                    id="date-format"
                    value={dateFormat}
                    onChange={(e) => setDateFormat(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="DD/MM/YYYY">DD/MM/YYYY (India Standard)</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="time-format" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Time Format
                  </label>
                  <select
                    id="time-format"
                    value={timeFormat}
                    onChange={(e) => setTimeFormat(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="12h">12-Hour (AM/PM)</option>
                    <option value="24h">24-Hour</option>
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowNegativeStock}
                    onChange={(e) => setAllowNegativeStock(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                  />
                  <div>
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Allow Negative Stock Override (Owner Policy)
                    </span>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      By default, Menova Local prevents negative ingredient stock during sales.
                      Enable this only if your café operations require billing before stock entry.
                    </p>
                  </div>
                </label>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={taxEnabled}
                    onChange={(e) => setTaxEnabled(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                  />
                  <div>
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Enable Optional Tax Calculation on Bills
                    </span>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Optional configurable feature only. Enabling this does not imply automated
                      statutory GST return filing or legal tax compliance certification.
                    </p>
                  </div>
                </label>

                {taxEnabled ? (
                  <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                    <div>
                      <label htmlFor="tax-label" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Tax Display Label
                      </label>
                      <input
                        id="tax-label"
                        type="text"
                        value={taxLabel}
                        onChange={(e) => setTaxLabel(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="tax-rate" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Default Tax Rate (%)
                      </label>
                      <input
                        id="tax-rate"
                        type="number"
                        step="0.01"
                        min="0"
                        max="50"
                        value={taxRatePercent}
                        onChange={(e) => setTaxRatePercent(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="flex justify-end border-t border-slate-100 dark:border-slate-800 pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save Business Settings'}
                </button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {/* TAB 3: RECEIPT DEFAULTS */}
      {activeTab === 'receipt' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title="Thermal Receipt Configuration"
              description="Prepares bill formatting for future 80mm thermal receipt printer integration."
            />
            <CardBody>
              <form onSubmit={handleReceiptSubmit} className="space-y-4">
                <div>
                  <label htmlFor="paper-width" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Printer Paper Width
                  </label>
                  <select
                    id="paper-width"
                    value={paperWidthMm}
                    onChange={(e) => setPaperWidthMm(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="80">80 mm (Standard Thermal POS)</option>
                    <option value="58">58 mm (Compact Thermal)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="receipt-header" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Receipt Header Note
                  </label>
                  <input
                    id="receipt-header"
                    type="text"
                    value={receiptHeader}
                    onChange={(e) => setReceiptHeader(e.target.value)}
                    placeholder="e.g. Welcome to Aroma House"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label htmlFor="receipt-footer" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Receipt Footer Note
                  </label>
                  <input
                    id="receipt-footer"
                    type="text"
                    value={receiptFooter}
                    onChange={(e) => setReceiptFooter(e.target.value)}
                    placeholder="Thank you for visiting!"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showAddress}
                      onChange={(e) => setShowAddress(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                    />
                    Show café address on receipt
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPhone}
                      onChange={(e) => setShowPhone(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                    />
                    Show café phone number on receipt
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showGstin}
                      onChange={(e) => setShowGstin(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                    />
                    Show GSTIN on receipt (when entered)
                  </label>
                </div>

                <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="receipt-printer"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Target Physical Printer ({printersList.length} OS printer(s) detected)
                    </label>
                    <button
                      type="button"
                      onClick={() => void loadPrinters()}
                      className="text-[11px] font-medium text-slate-600 dark:text-slate-400 underline hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Refresh Printers
                    </button>
                  </div>
                  <select
                    id="receipt-printer"
                    value={printerName}
                    onChange={(e) => setPrinterName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Ask on Print (OS Print Dialog / Save PDF)</option>
                    {printersList.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.displayName} {p.isDefault ? '(OS Default)' : ''}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={silentPrint}
                      onChange={(e) => setSilentPrint(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                    />
                    Silent 1-click print directly to selected thermal printer (no popup dialog)
                  </label>
                </div>

                <div className="flex justify-end border-t border-slate-100 dark:border-slate-800 pt-4">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Saving...' : 'Save Receipt Defaults'}
                  </button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title={`${paperWidthMm}mm Receipt Preview`}
              description="Sample preview using your saved café identity."
            />
            <CardBody>

              <div className="menova-receipt-paper mx-auto max-w-[280px] rounded border border-slate-300 bg-white p-4 font-mono text-[11px] leading-relaxed text-slate-900 shadow-xs">
                <div className="text-center">
                  <div className="text-xs font-bold uppercase">
                    {name || 'YOUR CAFÉ NAME'}
                  </div>
                  {receiptHeader ? <div className="mt-0.5">{receiptHeader}</div> : null}
                  {showAddress && previewAddress ? (
                    <div className="mt-0.5 text-[10px] text-slate-600">{previewAddress}</div>
                  ) : null}
                  {showPhone && phone ? (
                    <div className="text-[10px] text-slate-600">Tel: {phone}</div>
                  ) : null}
                  {showGstin && gstin ? (
                    <div className="text-[10px] text-slate-600">GSTIN: {gstin.toUpperCase()}</div>
                  ) : null}
                </div>
                <div className="my-2 border-t border-dashed border-slate-400" />
                <div className="flex justify-between text-[10px]">
                  <span>SAMPLE BILL</span>
                  <span>INR (₹)</span>
                </div>
                <div className="my-2 border-t border-dashed border-slate-400" />
                <div className="flex justify-between">
                  <span>1x Filter Coffee</span>
                  <span>₹60.00</span>
                </div>
                <div className="flex justify-between">
                  <span>1x Veg Sandwich</span>
                  <span>₹120.00</span>
                </div>
                <div className="my-2 border-t border-dashed border-slate-400" />
                <div className="flex justify-between font-bold">
                  <span>TOTAL</span>
                  <span>₹180.00</span>
                </div>
                <div className="mt-3 text-center text-[10px] text-slate-600">
                  {receiptFooter || 'Thank you for visiting!'}
                </div>
              </div>
            </CardBody>
          </Card>
        </div>
      ) : null}

      {/* TAB: APPEARANCE */}
      {activeTab === 'appearance' ? (
        <Card>
          <CardHeader
            title="Appearance &amp; Theme Preference"
            description="Choose Light Mode, Dark Mode, or automatically match your operating system theme. Stored separately from your café SQLite database."
            action={
              <StatusBadge tone="info">
                Active: {resolvedTheme === 'dark' ? 'Dark' : 'Light'}
              </StatusBadge>
            }
          />
          <CardBody className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-700/80 dark:bg-[#1b263b]">
              <div>
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  Currently Selected Theme:{' '}
                </span>
                <strong
                  data-testid="current-theme-label"
                  className="text-slate-900 dark:text-slate-100"
                >
                  {themePreference === 'light'
                    ? 'Light Mode'
                    : themePreference === 'dark'
                      ? 'Dark Mode'
                      : 'Follow System'}
                </strong>
                <span className="ml-2 text-slate-500 dark:text-slate-400">
                  (Rendering in {resolvedTheme === 'dark' ? 'Dark' : 'Light'} appearance
                  {themePreference === 'system'
                    ? ` · OS preference: ${systemPrefersDark ? 'Dark' : 'Light'}`
                    : ''}
                  )
                </span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Applies immediately across all screens and persists across restarts.
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Application appearance theme"
              className="grid grid-cols-1 gap-4 md:grid-cols-3"
            >
              {(
                [
                  {
                    id: 'light',
                    title: 'Light Mode',
                    subtitle: 'Crisp bright counter workspace',
                    detail:
                      'Clean daylight contrast with white panels and deep slate typography.',
                    icon: Sun
                  },
                  {
                    id: 'dark',
                    title: 'Dark Mode',
                    subtitle: 'Low-glare charcoal café workspace',
                    detail:
                      'Deep navy-charcoal surfaces with Menova amber accents designed for dim evening counters.',
                    icon: Moon
                  },
                  {
                    id: 'system',
                    title: 'Follow System',
                    subtitle: 'Automatic OS synchronization',
                    detail:
                      'Switches seamlessly whenever your Windows or desktop OS toggles light/dark appearance.',
                    icon: Monitor
                  }
                ] as Array<{
                  id: ThemePreference;
                  title: string;
                  subtitle: string;
                  detail: string;
                  icon: typeof Sun;
                }>
              ).map((option) => {
                const Icon = option.icon;
                const selected = themePreference === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`theme-option-${option.id}`}
                    onClick={() => {
                      void setThemePreference(option.id).then(() => {
                        setFeedback({
                          type: 'success',
                          text: `Appearance updated to ${option.title}.`
                        });
                      });
                    }}
                    className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-amber-500 bg-amber-50/60 ring-2 ring-amber-500/30 dark:border-amber-400 dark:bg-amber-950/25 dark:ring-amber-400/25'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1b263b] dark:hover:border-slate-600 dark:hover:bg-[#202e47]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ${
                            selected
                              ? 'bg-slate-900 text-amber-400 dark:bg-amber-500 dark:text-slate-950'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <Icon className="h-4.5 w-4.5" />
                        </span>
                        {selected ? (
                          <StatusBadge tone="success">Selected</StatusBadge>
                        ) : (
                          <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                            Click to apply
                          </span>
                        )}
                      </div>
                      <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {option.title}
                      </h3>
                      <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                        {option.subtitle}
                      </p>
                      <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {option.detail}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/45 dark:text-sky-200">
              <strong>Thermal Receipt &amp; Print Safeguard:</strong> Regardless of your screen theme,
              printed thermal receipts (58mm/80mm), Kitchen Order Tickets (KOTs), and printed reports
              always render on a clean white background with dark text so paper printouts remain sharp.
            </div>
          </CardBody>
        </Card>
      ) : null}

      {/* TAB 4: USERS & SECURITY */}
      {activeTab === 'users' ? (
        <div className="space-y-5">
          {!authSession?.hasUsers ? (
            <Card>
              <CardHeader
                title="Setup Initial Owner Account"
                description="Menova Local has no hardcoded default credentials. Create the Owner account to enforce login authentication and Cashier role restrictions."
              />
              <CardBody>
                <form onSubmit={handleSetupOwnerSubmit} className="max-w-md space-y-3.5">
                  <div>
                    <label htmlFor="setup-owner-user" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Owner Username *
                    </label>
                    <input
                      id="setup-owner-user"
                      type="text"
                      required
                      minLength={3}
                      value={setupUsername}
                      onChange={(e) => setSetupUsername(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="setup-owner-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Owner Full Name *
                    </label>
                    <input
                      id="setup-owner-name"
                      type="text"
                      required
                      value={setupFullName}
                      onChange={(e) => setSetupFullName(e.target.value)}
                      placeholder="e.g. Aarav Sharma"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="setup-owner-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Password (min 6 characters) *
                    </label>
                    <input
                      id="setup-owner-pass"
                      type="password"
                      required
                      minLength={6}
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="setup-owner-confirm" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Confirm Password *
                    </label>
                    <input
                      id="setup-owner-confirm"
                      type="password"
                      required
                      minLength={6}
                      value={setupConfirm}
                      onChange={(e) => setSetupConfirm(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {saving ? 'Creating Owner...' : 'Create Owner & Enable Login'}
                  </button>
                </form>
              </CardBody>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader
                  title="Staff Accounts & Roles"
                  description={`Signed in as ${authSession.currentUser?.fullName ?? 'Staff'} (${authSession.currentUser?.role ?? 'unknown'})`}
                  action={
                    <button
                      type="button"
                      onClick={() => openUserModal()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add Staff User
                    </button>
                  }
                />
                <CardBody className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Username</th>
                        <th className="px-3 py-2">Full Name</th>
                        <th className="px-3 py-2">Role</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {usersList.map((u) => (
                        <tr key={u.id}>
                          <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {u.username}
                          </td>
                          <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">{u.fullName}</td>
                          <td className="px-3 py-2.5 uppercase">
                            <StatusBadge tone={u.role === 'owner' ? 'info' : 'neutral'}>
                              {u.role}
                            </StatusBadge>
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusBadge tone={u.isActive ? 'success' : 'danger'}>
                              {u.isActive ? 'Active' : 'Disabled'}
                            </StatusBadge>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => openUserModal(u)}
                              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                            >
                              Edit / Reset Password
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardBody>
              </Card>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <Card>
                  <CardHeader title="Change Current Password" />
                  <CardBody>
                    <form onSubmit={handleChangePassword} className="space-y-3">
                      <div>
                        <label htmlFor="cur-pwd" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Current Password
                        </label>
                        <input
                          id="cur-pwd"
                          type="password"
                          required
                          value={curPwd}
                          onChange={(e) => setCurPwd(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="new-pwd" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          New Password (min 6 chars)
                        </label>
                        <input
                          id="new-pwd"
                          type="password"
                          required
                          minLength={6}
                          value={newPwd}
                          onChange={(e) => setNewPwd(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                      >
                        Update Password
                      </button>
                    </form>
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader
                    title="Role Permission Matrix"
                    description="Database-backed RBAC enforced on every IPC handler"
                  />
                  <CardBody className="space-y-2.5 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">Owner</div>
                      <div className="mt-0.5 text-slate-600 dark:text-slate-400">
                        {rolePerms?.owner?.join(', ') ?? 'All system permissions'}
                      </div>
                    </div>
                    <div className="border-t border-slate-100 dark:border-slate-800 pt-2">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">Cashier</div>
                      <div className="mt-0.5 text-slate-600 dark:text-slate-400">
                        {rolePerms?.cashier?.join(', ') ??
                          'pos.operate, tables.manage, kitchen.operate, customers.manage'}
                      </div>
                    </div>
                  </CardBody>
                </Card>
              </div>
            </>
          )}
        </div>
      ) : null}

      {/* TAB 5: BACKUP & RESTORE */}
      {activeTab === 'backups' ? (
        <div className="space-y-5">
          <Card>
            <CardHeader
              title="SQLite Backup Configuration & Manual Snapshots"
              description="Uses SQLite’s online backup API (safe under WAL mode) and runs integrity_check on every backup."
              action={
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleCreateBackup('pre_update')}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                  >
                    Pre-Update Snapshot
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleCreateBackup('manual')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                  >
                    <HardDriveDownload className="h-3.5 w-3.5" />
                    Create Manual Backup
                  </button>
                </div>
              }
            />
            <CardBody>
              <form onSubmit={handleSaveBackupConfig} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="backup-dest"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Backup Destination Folder (Local / USB External Drive)
                    </label>
                    <div className="mt-1 flex gap-2">
                      <input
                        id="backup-dest"
                        type="text"
                        value={backupDestDir}
                        onChange={(e) => setBackupDestDir(e.target.value)}
                        placeholder="Default local app backups directory"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => void handleChooseBackupFolder()}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Browse USB / Folder
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="backup-ret"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Auto-Backup Rotation (Days to Keep)
                    </label>
                    <input
                      id="backup-ret"
                      type="number"
                      min={1}
                      max={365}
                      value={backupRetentionDays}
                      onChange={(e) => setBackupRetentionDays(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoDailyBackup}
                    onChange={(e) => setAutoDailyBackup(e.target.checked)}
                  />
                  Enable automatic daily verified backup on startup
                </label>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Backup Settings
                  </button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Backup History & Safe Restore Wizard"
              description="Restoring verifies integrity, foreign keys & schema compatibility, then creates a pre-restore snapshot first."
              action={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleChooseRestoreFile()}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 cursor-pointer"
                  >
                    <FolderOpen className="h-3 w-3" />
                    Restore External .db...
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadBackups()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingBackups ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              }
            />
            <CardBody>
              {backupsList.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No backup files found in destination.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2">File Name</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Integrity</th>
                        <th className="px-3 py-2 text-right">Size</th>
                        <th className="px-3 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {backupsList.map((b) => (
                        <tr key={b.filePath}>
                          <td className="px-3 py-2">
                            <div className="font-mono font-medium text-slate-900 dark:text-slate-100">{b.fileName}</div>
                            <div className="text-[10px] text-slate-400 dark:text-slate-500">
                              {new Date(b.createdAt).toLocaleString('en-IN', {
                                timeZone: 'Asia/Kolkata'
                              })}
                            </div>
                          </td>
                          <td className="px-3 py-2 uppercase text-[11px] text-slate-600 dark:text-slate-400">
                            {b.kind.replace('_', ' ')}
                          </td>
                          <td className="px-3 py-2">
                            <StatusBadge
                              tone={b.integrityOk && b.schemaCompatible ? 'success' : 'danger'}
                            >
                              {b.integrityOk && b.schemaCompatible
                                ? `Verified (${b.migrationsCount} migrations)`
                                : b.incompatibilityReason || 'Corrupt / Incompatible'}
                            </StatusBadge>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {Math.round(b.sizeBytes / 1024)} KB
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              disabled={!b.integrityOk || !b.schemaCompatible}
                              onClick={() => {
                                setRestoreConfirmText('');
                                setRestoreConfirmTarget(b);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 cursor-pointer disabled:opacity-40"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Restore
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Wipe Business Data"
              description="Clear café records and setup while keeping your license and backup files."
            />
            <CardBody>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-2xl text-xs text-slate-600 dark:text-slate-400">
                  This permanently removes orders, payments, inventory, customers, staff accounts,
                  café profile, settings, and audit history. The app returns to first-time setup.
                  Existing backups are not deleted and may still contain this data.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setWipeConsent(false);
                    setWipeConfirmText('');
                    setWipeConfirmOpen(true);
                  }}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200 dark:hover:bg-rose-950/70 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Wipe Business Data
                </button>
              </div>
            </CardBody>
          </Card>
        </div>
      ) : null}

      {/* TAB 6: LICENSING */}
      {activeTab === 'license' ? (
        <div className="space-y-5">
          <Card>
            <CardHeader
              title="Offline Software License Status"
              description="Verified offline with bundled Ed25519 public key only (no private signing key inside app)."
            />
            <CardBody className="space-y-4">
              {licenseStatus ? (
                <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-4 text-xs sm:grid-cols-2">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Current State</div>
                    <div className="mt-1 flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                      <StatusBadge
                        tone={
                          licenseStatus.businessOperationsLocked
                            ? 'danger'
                            : licenseStatus.uiPhase === 'active'
                              ? 'success'
                              : 'warning'
                        }
                      >
                        {licenseStatus.status.toUpperCase()}
                      </StatusBadge>
                      <span>{licenseStatus.statusMessage}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Days Remaining &amp; Validity</div>
                    <div className="mt-1 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {licenseStatus.isPerpetual
                        ? 'Perpetual Offline License'
                        : `${licenseStatus.daysRemaining} day(s) remaining`}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Machine / Terminal Reference</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-slate-800 dark:text-slate-200">
                        {licenseStatus.machineFingerprint}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard
                            ?.writeText(licenseStatus.machineFingerprint)
                            .then(() => {
                              setFpCopied(true);
                              setFeedback({
                                type: 'success',
                                text: `Machine fingerprint ${licenseStatus.machineFingerprint} copied.`
                              });
                              setTimeout(() => setFpCopied(false), 2000);
                            })
                            .catch(() => {
                              setFeedback({
                                type: 'error',
                                text: 'Copy failed — select and copy fingerprint text manually.'
                              });
                            });
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                        {fpCopied ? 'Copied' : 'Copy Machine Fingerprint'}
                      </button>
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Clock Integrity</div>
                    <div className="mt-1 text-slate-800 dark:text-slate-200">
                      {licenseStatus.clockRollbackDetected
                        ? 'System clock rollback detected!'
                        : 'Normal monotonic timestamp'}
                    </div>
                  </div>
                </div>
              ) : null}

              <form onSubmit={handleActivateLicense} className="space-y-3">
                <label
                  htmlFor="license-key-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Paste Signed Offline License Key (Base64 Token or JSON Envelope)
                </label>
                <textarea
                  id="license-key-input"
                  rows={4}
                  required
                  value={licenseInput}
                  onChange={(e) => setLicenseInput(e.target.value)}
                  placeholder='{"payload":{...},"signature":"..."} or Base64 token'
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 p-3 font-mono text-xs"
                />
                <button
                  type="submit"
                  disabled={activatingLicense}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {activatingLicense ? 'Verifying Signature...' : 'Activate Offline License'}
                </button>
              </form>
            </CardBody>
          </Card>
        </div>
      ) : null}

      {/* TAB 7: SYSTEM & LOGS */}
      {activeTab === 'diagnostics' ? (
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="SQLite & Runtime Diagnostics"
              description="Live health telemetry from the Electron main process."
            />
            <CardBody>
              {health ? (
                <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <dt className="font-medium text-slate-500 dark:text-slate-400">Database Path</dt>
                    <dd className="mt-1 break-all font-mono text-slate-800 dark:text-slate-200">{health.databasePath}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500 dark:text-slate-400">Log File Path</dt>
                    <dd className="mt-1 break-all font-mono text-slate-800 dark:text-slate-200">{health.logFilePath}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500 dark:text-slate-400">SQLite Pragmas</dt>
                    <dd className="mt-1 text-slate-800 dark:text-slate-200">
                      WAL: {health.walMode ? 'Enabled' : 'Disabled'} · Foreign Keys:{' '}
                      {health.foreignKeysEnabled ? 'ON' : 'OFF'} · Integrity:{' '}
                      {health.integrityOk ? 'OK' : 'Error'}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500 dark:text-slate-400">Runtime Versions</dt>
                    <dd className="mt-1 text-slate-800 dark:text-slate-200">
                      Electron {health.electronVersion} · Node {health.nodeVersion} · Chromium{' '}
                      {health.chromiumVersion}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500 dark:text-slate-400">Platform & RAM</dt>
                    <dd className="mt-1 text-slate-800 dark:text-slate-200">
                      {health.platform} ({health.arch}) · {health.freeMemoryMb} /{' '}
                      {health.totalMemoryMb} MB free
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500 dark:text-slate-400">Applied Migrations</dt>
                    <dd className="mt-1 font-mono text-slate-800 dark:text-slate-200">
                      {health.migrationNames.length > 0
                        ? health.migrationNames.join(', ')
                        : 'None'}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">Loading diagnostics...</p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Application & Error Logs"
              description="Recent structured events recorded in the rotating local log file."
              action={
                <button
                  type="button"
                  onClick={() => void loadRecentLogs()}
                  disabled={loadingLogs}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
                  Refresh Logs
                </button>
              }
            />
            <CardBody>
              {logs.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <FileText className="h-4 w-4" />
                  No log entries loaded yet.
                </div>
              ) : (
                <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 dark:border dark:border-slate-800 p-3 font-mono text-[11px] text-slate-200">
                  {logs.map((entry, idx) => (
                    <div
                      key={`${entry.timestamp}-${idx}`}
                      className="border-b border-slate-800/70 py-1.5 last:border-b-0"
                    >
                      <span className="text-slate-400 dark:text-slate-500">{entry.timestamp}</span>{' '}
                      <span
                        className={`font-semibold uppercase ${
                          entry.level === 'error' || entry.level === 'fatal'
                            ? 'text-rose-400'
                            : entry.level === 'warn'
                              ? 'text-amber-300'
                              : 'text-emerald-400'
                        }`}
                      >
                        [{entry.level}]
                      </span>{' '}
                      <span className="text-sky-300">[{entry.scope}]</span>{' '}
                      <span>{entry.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      ) : null}

      {/* TAB 5: ABOUT */}
      {activeTab === 'about' ? (
        <Card>
          <CardHeader
            title={`${APP_META.NAME} v${APP_META.VERSION}`}
            description={`Developed by ${APP_META.VENDOR} · ${APP_META.PHASE}`}
          />
          <CardBody className="space-y-4 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <p>
              <strong>Menova Local</strong> is an offline-first desktop café management and POS
              application built with Electron, React, TypeScript, Drizzle ORM, and local SQLite
              (WAL mode with foreign-key enforcement and version-controlled migrations).
            </p>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-4">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">OS Security Notice</h3>
              <p className="mt-1">{APP_META.WINDOWS_SUPPORT_NOTICE}</p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">Hardware Target</h3>
              <p className="mt-1">
                Designed to run responsively on single-computer 64-bit Windows 10/11 installations
                with 4 GB RAM (8 GB RAM recommended for larger long-term histories).
              </p>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {/* User Create/Edit Modal */}
      {userFormOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingUser ? `Edit User "${editingUser.username}"` : 'Add Staff Account'}
              </h3>
            </div>
            <form onSubmit={handleSaveUser} className="space-y-3.5 p-5">
              <div>
                <label htmlFor="u-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Username *
                </label>
                <input
                  id="u-username"
                  type="text"
                  required
                  minLength={3}
                  disabled={Boolean(editingUser)}
                  value={uUsername}
                  onChange={(e) => setUUsername(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label htmlFor="u-fullname" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Full Name *
                </label>
                <input
                  id="u-fullname"
                  type="text"
                  required
                  value={uFullName}
                  onChange={(e) => setUFullName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="u-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Role *
                </label>
                <select
                  id="u-role"
                  value={uRole}
                  onChange={(e) => setURole(e.target.value as RoleName)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                >
                  <option value="cashier">Cashier (POS, Tables, Kitchen, Customers)</option>
                  <option value="owner">Owner (Full Administrative Access)</option>
                </select>
              </div>
              <div>
                <label htmlFor="u-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {editingUser ? 'Reset Password (leave blank to keep unchanged)' : 'Password *'}
                </label>
                <input
                  id="u-pass"
                  type="password"
                  required={!editingUser}
                  minLength={6}
                  value={uPassword}
                  onChange={(e) => setUPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={uActive}
                  onChange={(e) => setUActive(e.target.checked)}
                />
                Account Active
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUserFormOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                >
                  Save User
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Destructive Recovery Confirmation Modal */}
      {restoreConfirmTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/80 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-amber-300 dark:border-amber-700/70 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-amber-100 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/40 px-5 py-4">
              <h3 className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                Confirm Database Restore?
              </h3>
            </div>
            <div className="space-y-3 p-5 text-xs text-slate-700 dark:text-slate-300">
              <p>
                You are about to restore Menova Local from{' '}
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {restoreConfirmTarget.fileName}
                </strong>
                .
              </p>
              <p>
                A <strong>pre-restore safety backup</strong> of your current live database will be
                created first so your existing data is never lost without a rollback point.
              </p>
              <div>
                <label
                  htmlFor="restore-confirm-input"
                  className="block font-medium text-slate-800 dark:text-slate-200"
                >
                  Type <code className="rounded bg-slate-100 dark:bg-[#202e47] px-1 py-0.5 font-mono">RESTORE</code>{' '}
                  to confirm replacement:
                </label>
                <input
                  id="restore-confirm-input"
                  type="text"
                  value={restoreConfirmText}
                  onChange={(e) => setRestoreConfirmText(e.target.value)}
                  placeholder="RESTORE"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setRestoreConfirmTarget(null);
                    setRestoreConfirmText('');
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={restoring || restoreConfirmText.trim().toUpperCase() !== 'RESTORE'}
                  onClick={() => void handleConfirmRestore()}
                  className="rounded-lg bg-amber-900 dark:bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800 dark:hover:bg-amber-500 cursor-pointer disabled:opacity-40"
                >
                  {restoring ? 'Restoring...' : 'Confirm & Restore Database'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      {wipeConfirmOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wipe-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 dark:bg-slate-950/80"
        >
          <div className="w-full max-w-md rounded-xl border border-rose-300 bg-white shadow-xl dark:border-rose-800/70 dark:bg-[#162032]">
            <div className="border-b border-rose-100 bg-rose-50 px-5 py-4 dark:border-rose-800/50 dark:bg-rose-950/40">
              <h3 id="wipe-confirm-title" className="text-sm font-semibold text-rose-950 dark:text-rose-200">
                Permanently Wipe Business Data?
              </h3>
            </div>
            <div className="space-y-4 p-5 text-xs text-slate-700 dark:text-slate-300">
              <p>
                This deletes business records, café setup, staff accounts, settings, and audit
                history. Your license and backup files are kept. This cannot be undone from the app;
                a backup may restore the deleted data.
              </p>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={wipeConsent}
                  onChange={(e) => setWipeConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>I understand and consent to permanently deleting the listed data.</span>
              </label>
              <div>
                <label htmlFor="wipe-confirm-input" className="block font-medium">
                  Type <code className="rounded bg-slate-100 px-1 py-0.5 font-mono dark:bg-[#202e47]">WIPE</code> to continue:
                </label>
                <input
                  id="wipe-confirm-input"
                  type="text"
                  value={wipeConfirmText}
                  onChange={(e) => setWipeConfirmText(e.target.value)}
                  placeholder="WIPE"
                  autoComplete="off"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs dark:border-slate-700"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setWipeConfirmOpen(false)}
                  disabled={wiping}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={wiping || !wipeConsent || wipeConfirmText.trim().toUpperCase() !== 'WIPE'}
                  onClick={() => void handleWipeBusinessData()}
                  className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-500 cursor-pointer disabled:opacity-40"
                >
                  {wiping ? 'Wiping...' : 'Confirm Wipe'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
