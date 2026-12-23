import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Code2,
  Copy,
  Database,
  ExternalLink,
  Folder,
  HelpCircle,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  Save,
  Settings,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { APPS_SCRIPT_TEMPLATE } from '../services/googleDrive';
import { DEFAULT_SETTINGS } from '../services/settingsStorage';
import { getUserDriveFolders } from '../services/userStorage';
import type {
  DriveConnectionMode,
  DriveSettings,
  DriveUserProfile,
} from '../types/recording';
import type {
  AppUser,
  CreateUserInput,
  UpdateUserInput,
} from '../types/user';
import { UserManagementSection } from './UserManagementSection';

export type SettingSubTab = 'drive' | 'users';

interface SettingPageProps {
  subTab: SettingSubTab;
  onChangeSubTab: (tab: SettingSubTab) => void;
  settings: DriveSettings;
  accessToken: string | null;
  userProfile: DriveUserProfile | null;
  isConnected: boolean;
  isSyncing: boolean;
  syncError: string | null;
  onSaveSettings: (next: DriveSettings) => Promise<void> | void;
  onConnectOAuth: (clientId: string, draftSettings: DriveSettings) => Promise<void>;
  onDisconnectOAuth: () => void;
  onClearAllData: () => Promise<void> | void;
  onTestSync: (draftSettings: DriveSettings) => Promise<void>;
  users: AppUser[];
  activeUser: AppUser;
  userStorageMode: 'mysql' | 'local';
  settingsStorageMode: 'mysql' | 'local';
  onCreateUser: (input: CreateUserInput) => Promise<void> | void;
  onUpdateUser: (userId: string, updates: UpdateUserInput) => Promise<void> | void;
  onDeleteUser: (userId: string) => Promise<void> | void;
  onSwitchUser: (userId: string) => void;
}

export function SettingPage({
  subTab,
  onChangeSubTab,
  settings,
  accessToken,
  userProfile,
  isConnected,
  isSyncing,
  syncError,
  onSaveSettings,
  onConnectOAuth,
  onDisconnectOAuth,
  onClearAllData,
  onTestSync,
  users,
  activeUser,
  userStorageMode,
  settingsStorageMode,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onSwitchUser,
}: SettingPageProps) {
  const isSuperAdmin = activeUser.role === 'Super Admin';
  const [prevSettings, setPrevSettings] = useState<DriveSettings>(settings);
  const [draft, setDraft] = useState<DriveSettings>(settings);
  const [extensionsText, setExtensionsText] = useState<string>(
    settings.allowedExtensions.join(', ')
  );

  if (settings !== prevSettings) {
    setPrevSettings(settings);
    setDraft(settings);
    setExtensionsText(settings.allowedExtensions.join(', '));
  }
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isConnectingOAuth, setIsConnectingOAuth] = useState(false);
  const [isUploadingSecret, setIsUploadingSecret] = useState(false);
  const [oauthSecretInput, setOauthSecretInput] = useState('');
  const [oauthSecretReady, setOauthSecretReady] = useState(false);

  // Help / template toggles
  const [showGuide, setShowGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  const activeFolders = getUserDriveFolders(activeUser);
  const activeFolderId = activeFolders[0]?.folderId || '';
  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  const authorizedOrigins = Array.from(
    new Set([
      currentOrigin,
      ...(typeof window !== 'undefined' && window.location.hostname === 'localhost'
        ? ['http://localhost', 'http://localhost:5173']
        : []),
    ])
  );

  const buildUpdatedSettings = (): DriveSettings => {
    const parsedExtensions = extensionsText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .map((s) => (s.startsWith('.') ? s : `.${s}`));

    return {
      ...draft,
      folderInput: activeUser.driveFolderInput,
      folderId: activeUser.driveFolderId,
      folderName: activeUser.driveFolderName,
      resourceKey: activeUser.driveResourceKey,
      allowedExtensions:
        parsedExtensions.length > 0
          ? parsedExtensions
          : ['.mp3', '.wav', '.m4a', '.mp4', '.ogg'],
    };
  };

  const handleTestSync = async () => {
    setStatusMessage(null);
    const updated = buildUpdatedSettings();
    setDraft(updated);
    try {
      await onTestSync(updated);
      setStatusMessage({
        type: 'success',
        text:
          updated.mode === 'none'
            ? 'Pengaturan disimpan. Mode koneksi belum dipilih.'
            : 'Tes koneksi berhasil! Pengaturan disimpan & data folder Google Drive disinkronkan.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan data dari Google Drive.',
      });
    }
  };

  const handleSaveAndSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    const updated = buildUpdatedSettings();
    setDraft(updated);
    try {
      await onSaveSettings(updated);
      setStatusMessage({
        type: 'success',
        text:
          updated.mode === 'none'
            ? 'Pengaturan disimpan. Koneksi Google Drive dinonaktifkan.'
            : 'Pengaturan disimpan dan data berhasil disinkronkan.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan data dari Google Drive.',
      });
    }
  };

  const handleOAuthLogin = async () => {
    if (activeUser.role !== 'Super Admin') {
      setStatusMessage({
        type: 'error',
        text: 'Hanya Super Admin yang dapat menggunakan OAuth 2.0.',
      });
      return;
    }
    setStatusMessage(null);
    setIsConnectingOAuth(true);
    try {
      const updated = buildUpdatedSettings();
      await onConnectOAuth(updated.clientId, updated);
      setStatusMessage({
        type: 'success',
        text: 'Berhasil terhubung ke akun Google Drive Anda!',
      });
    } catch (err) {
      const errorText =
        err instanceof Error
          ? err.message
          : 'Gagal menghubungkan akun Google Drive.';
      const isOriginError = /invalid_client|origin|registered origin|redirect_uri|redirect uri/i.test(errorText);
      setStatusMessage({
        type: 'error',
        text: isOriginError
          ? `Google menolak OAuth Client. Pastikan ID dan Secret berasal dari OAuth Client tipe Web application yang sama, lalu daftarkan ${authorizedOrigins.join(', ')} pada Authorized JavaScript origins dan Authorized redirect URIs di Google Cloud Console. Setelah disimpan, coba hubungkan ulang.`
          : errorText,
      });
    } finally {
      setIsConnectingOAuth(false);
    }
  };

  const handleSaveOAuthSecret = async () => {
    setStatusMessage(null);
    setIsUploadingSecret(true);
    try {
      if (!draft.clientId.trim()) throw new Error('Isi Client ID sebelum mengunggah file kredensial.');
      if (!oauthSecretInput.trim()) throw new Error('Tempel Client Secret terlebih dahulu.');
      await onSaveSettings({ ...buildUpdatedSettings(), mode: 'oauth' });
      const form = new FormData();
      form.append('clientSecret', oauthSecretInput.trim());
      form.append('origin', window.location.origin);
      form.append('activeUserId', activeUser.id);
      const response = await fetch('./oauth-api.php?action=save_secret', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        body: form,
      });
      const payload = await response.json() as { error?: string; saved?: boolean };
      if (!response.ok || !payload.saved) throw new Error(payload.error || 'Gagal menyimpan Client Secret.');
      setOauthSecretReady(true);
      setOauthSecretInput('');
      setStatusMessage({ type: 'success', text: 'Client Secret berhasil disimpan di server.' });
    } catch (err) {
      setStatusMessage({ type: 'error', text: err instanceof Error ? err.message : 'Gagal mengunggah Client Secret.' });
    } finally {
      setIsUploadingSecret(false);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      // ignore clipboard error
    }
  };

  const modeOptions: {
    id: DriveConnectionMode;
    title: string;
    desc: string;
    icon: typeof Shield;
  }[] = [
    {
      id: 'oauth',
      title: 'OAuth 2.0 (Akun Google)',
      desc: 'Untuk folder pribadi & kuota Drive asli',
      icon: Shield,
    },
    {
      id: 'apikey',
      title: 'Folder Publik (Link / API Key)',
      desc: 'Untuk folder bagikan link (tanpa login)',
      icon: KeyRound,
    },
    {
      id: 'apps_script',
      title: 'Apps Script URL',
      desc: 'Tanpa Google Cloud Console',
      icon: Code2,
    },
    {
      id: 'none',
      title: 'Belum Terhubung',
      desc: 'Nonaktif (data kosong)',
      icon: CloudOff,
    },
  ];
  const visibleModeOptions =
    activeUser.role === 'Super Admin'
      ? modeOptions
      : modeOptions.filter((option) => option.id !== 'oauth');

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Page Title */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2.5">
            <Settings className="h-6 w-6 text-slate-800" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {subTab === 'drive'
                ? (isSuperAdmin ? 'Setting & Koneksi Google Drive' : 'Setting & Koneksi Rekaman')
                : 'Pengaturan Pengguna & Hak Akses'}
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {subTab === 'drive'
              ? (isSuperAdmin ? 'Hubungkan folder Google Drive untuk mengambil daftar rekaman suara dan statistik secara otomatis' : 'Hubungkan folder rekaman untuk mengambil daftar suara dan statistik secara otomatis')
              : 'Kelola akun Super Admin, Admin, Operator, dan buat akun pengguna baru'}
          </p>
        </div>

        {subTab === 'drive' && isSuperAdmin && (
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <HelpCircle className="h-4 w-4 text-[#2563EB]" />
            <span>{showGuide ? 'Tutup Panduan' : 'Panduan Setup'}</span>
          </button>
        )}
      </div>

      {/* Setting Sub-Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200/80 bg-white p-1 shadow-xs">
        <button
          type="button"
          onClick={() => onChangeSubTab('drive')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
            subTab === 'drive'
              ? 'bg-[#081C3E] text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Cloud className="h-4 w-4" />
          <span>{isSuperAdmin ? 'Koneksi Google Drive' : 'Koneksi Rekaman'}</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeSubTab('users')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
            subTab === 'users'
              ? 'bg-[#081C3E] text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Pengaturan Pengguna</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] ${
              subTab === 'users'
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {users.length}
          </span>
        </button>
      </div>

      {subTab === 'users' ? (
        <UserManagementSection
          users={users}
          activeUser={activeUser}
          userStorageMode={userStorageMode}
          connectionMode={draft.mode}
          accessToken={accessToken}
          onCreateUser={onCreateUser}
          onUpdateUser={onUpdateUser}
          onDeleteUser={onDeleteUser}
          onSwitchUser={onSwitchUser}
        />
      ) : (
        <>

      {/* Setup Guide Accordion */}
      {showGuide && isSuperAdmin && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 text-sm text-slate-700">
          <h3 className="font-bold text-slate-900">
            Panduan Menghubungkan Google Drive
          </h3>
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            <div className="rounded-xl bg-white p-4 shadow-xs">
              <p className="font-semibold text-[#2563EB]">
                1. Metode OAuth 2.0 (Folder Pribadi)
              </p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-600">
                <li>
                  Buka Google Cloud Console → <b>APIs & Services → Library</b>,
                  aktifkan <b>Google Drive API</b>.
                </li>
                <li>
                  Masuk ke <b>Credentials → Create OAuth Client ID</b> (Web
                  application).
                </li>
                <li>
                  Pada <b>Authorized JavaScript origins</b> dan{' '}
                  <b>Authorized redirect URIs</b>, daftarkan origin berikut:{' '}
                  {authorizedOrigins.map((origin, index) => (
                    <span key={origin}>
                      {index > 0 ? ', ' : ''}
                      <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] font-semibold text-slate-900">
                        {origin}
                      </code>
                    </span>
                  ))}
                </li>
                <li>Client ID dan Client Secret berasal dari OAuth Client Web yang sama.</li>
                <li>
                  Atur Client Secret sebagai environment server{' '}
                  <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] font-semibold text-slate-900">JASVICALL_GOOGLE_CLIENT_SECRET</code>.
                  Jangan simpan secret di kode frontend atau masukkan ke halaman web.
                </li>
                <li>
                  Salin <b>Client ID</b> ke kolom di bawah lalu klik{' '}
                  <b>Hubungkan Akun Google Drive</b> sebagai Super Admin.
                </li>
              </ol>
            </div>

            <div className="rounded-xl bg-white p-4 shadow-xs">
              <p className="font-semibold text-emerald-700">
                2. Metode API Key (Folder Publik)
              </p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-600">
                <li>
                  Di Google Drive, klik kanan folder rekaman → <b>Bagikan</b> →
                  ubah akses ke <b>Siapa saja yang memiliki link (Pelihat)</b>.
                </li>
                <li>
                  Di Google Cloud Console (dengan Drive API aktif), buat{' '}
                  <b>API Key</b>.
                </li>
                <li>
                  Tempel <b>API Key</b> dan <b>Link Folder Drive</b> di bawah,
                  lalu simpan.
                </li>
              </ol>
            </div>

            <div className="rounded-xl bg-white p-4 shadow-xs">
              <p className="font-semibold text-purple-700">
                3. Metode Google Apps Script
              </p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-600">
                <li>
                  Buka <b>script.google.com</b>, buat proyek baru, lalu tempel
                  kode template di tab <b>Apps Script URL</b>.
                </li>
                <li>
                  Klik <b>Deploy → New deployment → Web app</b> (Execute as:{' '}
                  <i>Me</i>, Who has access: <i>Anyone</i>).
                </li>
                <li>Salin URL Web App dan tempel di pengaturan di bawah.</li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* Connection Status Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
              syncError
                ? 'bg-rose-50 text-rose-600'
                : isConnected
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-amber-50 text-amber-600'
            }`}
          >
            {isConnected ? (
              <Cloud className="h-6 w-6" />
            ) : (
              <CloudOff className="h-6 w-6" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {syncError
                  ? (isSuperAdmin ? 'Koneksi Google Drive Bermasalah' : 'Koneksi bermasalah')
                  : isConnected
                    ? (isSuperAdmin ? 'Terhubung ke Google Drive' : 'Koneksi aktif')
                    : (isSuperAdmin ? 'Belum Terhubung ke Google Drive' : 'Koneksi belum aktif')}
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  syncError
                    ? 'bg-rose-100 text-rose-700'
                    : isConnected
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-100 text-amber-800'
                }`}
              >
                {settings.mode === 'none' ? 'NONAKTIF' : settings.mode.toUpperCase()}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  settingsStorageMode === 'mysql'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                <Database className="h-3 w-3" />
                {settingsStorageMode === 'mysql'
                  ? 'Database SQL (jasvicall_db)'
                  : 'Penyimpanan Lokal'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {userProfile
                ? (isSuperAdmin ? `Akun Google: ${userProfile.name} (${userProfile.email})` : `Akun terhubung: ${userProfile.name}`)
                : activeFolders.length > 0
                  ? `Folder akun @${activeUser.username}: ${activeFolders
                      .map((f, idx) => f.folderName || `Folder ${idx + 1} (${f.folderId})`)
                      .join(', ')}`
                  : `Akun @${activeUser.username} belum memiliki folder rekaman. Tautkan folder di tab Pengaturan Pengguna.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeUser.role === 'Super Admin' && settings.mode === 'oauth' && accessToken && (
            <button
              type="button"
              onClick={onDisconnectOAuth}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Putuskan Akun
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              await onClearAllData();
              setDraft(DEFAULT_SETTINGS);
              setExtensionsText(DEFAULT_SETTINGS.allowedExtensions.join(', '));
              setStatusMessage({
                type: 'success',
                text: 'Semua data rekaman, sesi akun, dan pengaturan di database telah dibersihkan.',
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Bersihkan Semua Data
          </button>
          <button
            type="button"
            disabled={isSyncing}
            onClick={handleTestSync}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#081C3E] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0f2c5c] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            Tes & Sinkronkan
          </button>
        </div>
      </div>

      {/* Feedback Alerts */}
      {(statusMessage || syncError) && (
        <div
          className={`flex flex-col gap-2 rounded-xl border px-4 py-3 text-sm ${
            statusMessage?.type === 'success' && !syncError
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <div className="flex items-start gap-3">
            {statusMessage?.type === 'success' && !syncError ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{isSuperAdmin ? (syncError || statusMessage?.text) : (syncError || statusMessage?.text)?.replaceAll(/Google Drive/gi, 'folder rekaman')}</span>
          </div>

          {((syncError || statusMessage?.text || '').includes('izin') ||
            (syncError || statusMessage?.text || '').includes('permissions')) &&
            draft.mode === 'apikey' && (
              <div className="ml-7 flex flex-wrap items-center gap-2 pt-1">
                {activeFolderId && (
                  <a
                    href={`https://drive.google.com/drive/folders/${activeFolderId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-xs ring-1 ring-slate-200 transition hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#2563EB]" />
                    Buka Folder & Ubah Izin Bagikan
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, mode: 'apps_script' }))}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#081C3E] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0f2c5c]"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  Pakai Apps Script (Untuk Folder Pribadi)
                </button>
              </div>
            )}
        </div>
      )}

      {/* Main Form */}
      <form onSubmit={handleSaveAndSync} className="space-y-5">
        {/* Step 1: Connection Mode Selector */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h3 className="text-sm font-bold text-slate-900">
            {isSuperAdmin ? '1. Pilih Metode Koneksi Google Drive' : '1. Pilih Metode Koneksi'}
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {visibleModeOptions.map((opt) => {
              const Icon = opt.icon;
              const selected = draft.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, mode: opt.id }))}
                  className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-[#2563EB] bg-blue-50/60 ring-1 ring-[#2563EB]'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 ${
                      selected ? 'text-[#2563EB]' : 'text-slate-500'
                    }`}
                  />
                  <span className="mt-2 text-sm font-bold text-slate-900">
                    {opt.title}
                  </span>
                  <span className="mt-0.5 text-xs text-slate-500">
                    {opt.desc}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Mode-specific credentials */}
          {activeUser.role !== 'Super Admin' && draft.mode === 'oauth' && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              OAuth sedang dipakai sebagai metode koneksi, tetapi hanya Super Admin yang dapat menghubungkan atau menggunakannya. Pilih metode koneksi lain untuk mengubah pengaturan.
            </div>
          )}

          {activeUser.role === 'Super Admin' && draft.mode === 'oauth' && (
            <div className="mt-5 space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Google OAuth Client ID
                </label>
                <div className="mt-1.5 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    type="text"
                    value={draft.clientId}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, clientId: e.target.value }))
                    }
                    placeholder="Contoh: 1234567890-abcdefg.apps.googleusercontent.com"
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleOAuthLogin}
                    disabled={isConnectingOAuth || !draft.clientId.trim()}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
                  >
                    {isConnectingOAuth ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Cloud className="h-4 w-4" />
                    )}
                    <span>
                      {accessToken
                        ? 'Hubungkan Ulang Akun'
                        : 'Hubungkan Akun Google Drive'}
                    </span>
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Daftarkan origin{' '}
                  {authorizedOrigins.map((origin, index) => (
                    <span key={origin}>
                      {index > 0 ? ', ' : ''}
                      <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px] text-slate-700">
                        {origin}
                      </code>
                    </span>
                  ))}{' '}
                  di Authorized JavaScript origins pada Google Cloud Console.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Tempel Client Secret dari OAuth Client Web Google Cloud Console. Secret disimpan di server dan tidak dikirim ke browser.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <input type="password" autoComplete="new-password" value={oauthSecretInput} onChange={(e) => setOauthSecretInput(e.target.value)} placeholder="Tempel Client Secret di sini" className="min-w-64 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none" />
                  <button type="button" onClick={() => void handleSaveOAuthSecret()} disabled={isUploadingSecret || !oauthSecretInput.trim()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    {isUploadingSecret ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                    {isUploadingSecret ? 'Menyimpan…' : 'Simpan Secret'}
                  </button>
                  {oauthSecretReady && <span className="text-xs font-medium text-emerald-700">Secret tersimpan di server</span>}
                </div>
              </div>
            </div>
          )}

          {draft.mode === 'apikey' && (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <label className="block text-xs font-semibold text-slate-700">
                {isSuperAdmin ? 'Google Drive API Key (Opsional di localhost)' : 'API Key (Opsional di localhost)'}
              </label>
              <input
                type="password"
                value={draft.apiKey}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, apiKey: e.target.value }))
                }
                placeholder="Kosongkan jika pakai link folder publik, atau isi AIzaSy..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                {isSuperAdmin ? 'Folder Google Drive harus dibagikan sebagai ' : 'Folder rekaman harus dibagikan sebagai '}
                <b>Siapa saja yang memiliki link (Pelihat)</b>. Di server
                localhost (Laragon/XAMPP), folder publik tetap bisa dibaca
                otomatis meski tanpa API Key atau jika API Key ditolak Drive.
              </p>
            </div>
          )}

          {draft.mode === 'apps_script' && (
            <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  URL Web App Google Apps Script
                </label>
                <input
                  type="url"
                  value={draft.appsScriptUrl}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, appsScriptUrl: e.target.value }))
                  }
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Template Kode Google Apps Script (Salin ke script.google.com)
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedScript ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Salin Kode
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">
                  {APPS_SCRIPT_TEMPLATE}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Step 2: Sync Filters & Per-Account Folder Info */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h3 className="text-sm font-bold text-slate-900">
            2. Filter Ekstensi & Jadwal Sinkronisasi Folder
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Pemilihan folder {isSuperAdmin ? 'Google Drive' : 'rekaman'} sekarang diatur per akun pada menu{' '}
            <b>Pengaturan Pengguna</b> agar setiap akun hanya mengakses folder
            miliknya sendiri.
          </p>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2 flex flex-col justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/50 p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <Folder className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    Folder {isSuperAdmin ? 'Google Drive ' : 'rekaman '}Akun Aktif (@{activeUser.username})
                  </p>
                  {activeFolders.length > 0 ? (
                    <div className="mt-1 space-y-1">
                      {activeFolders.map((slot, idx) => (
                        <div
                          key={`${slot.folderId}-${idx}`}
                          className="flex flex-wrap items-center gap-2 text-xs text-slate-600"
                        >
                          <span className="font-semibold text-slate-900">
                            Folder {idx + 1}: {slot.folderName || 'Folder Drive'}
                          </span>
                          <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                            {slot.folderId}
                          </code>
                          <a
                            href={`https://drive.google.com/drive/folders/${slot.folderId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#2563EB] hover:underline"
                          >
                            <span>Buka</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-0.5 text-xs text-amber-700">
                      Belum ada folder {isSuperAdmin ? 'Google Drive' : 'rekaman'} yang ditautkan ke akun ini.
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onChangeSubTab('users')}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#2563EB] shadow-xs ring-1 ring-blue-200 transition hover:bg-blue-50"
              >
                <Users className="h-3.5 w-3.5" />
                <span>Atur Folder di Buat / Edit Akun</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Ekstensi File Audio yang Dibaca
              </label>
              <input
                type="text"
                value={extensionsText}
                onChange={(e) => setExtensionsText(e.target.value)}
                placeholder=".mp3, .wav, .m4a, .ogg"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.includeSubfolders}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      includeSubfolders: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]"
                />
                <span>
                  Pindai juga seluruh subfolder di dalam folder utama (hingga 6
                  tingkat ke dalam)
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Step 3: General & Storage */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h3 className="text-sm font-bold text-slate-900">
            3. Identitas Instansi
          </h3>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nama Instansi / Lokasi
              </label>
              <input
                type="text"
                value={draft.organizationName}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, organizationName: e.target.value }))
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nama Aplikasi (Header)
              </label>
              <input
                type="text"
                value={draft.appName}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, appName: e.target.value }))
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
            </div>

          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-end gap-3">
          <button
            type="submit"
            disabled={isSyncing}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
          >
            {isSyncing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>Simpan & Sinkronkan</span>
          </button>
        </div>
      </form>
        </>
      )}
    </div>
  );
}
