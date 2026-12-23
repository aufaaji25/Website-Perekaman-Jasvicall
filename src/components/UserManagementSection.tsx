import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Database,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  Link2,
  Loader2,
  LogIn,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { fetchDriveFolders } from '../services/googleDrive';
import { extractFolderId } from '../services/settingsStorage';
import { getUserDriveFolders } from '../services/userStorage';
import type { DriveConnectionMode, DriveFolderItem } from '../types/recording';
import type {
  AppUser,
  CreateUserInput,
  UpdateUserInput,
  UserRole,
} from '../types/user';
import { formatDateMediumID } from '../utils/format';

interface UserManagementSectionProps {
  users: AppUser[];
  activeUser: AppUser;
  userStorageMode: 'mysql' | 'local';
  connectionMode: DriveConnectionMode;
  accessToken: string | null;
  onCreateUser: (input: CreateUserInput) => Promise<void> | void;
  onUpdateUser: (userId: string, updates: UpdateUserInput) => Promise<void> | void;
  onDeleteUser: (userId: string) => Promise<void> | void;
  onSwitchUser: (userId: string) => void;
}

const ROLE_STYLES: Record<UserRole, string> = {
  'Super Admin': 'border-purple-200 bg-purple-50 text-purple-700',
  Admin: 'border-blue-200 bg-blue-50 text-[#2563EB]',
  Operator: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  Viewer: 'border-slate-200 bg-slate-100 text-slate-600',
};

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  'Super Admin':
    'Akses penuh: Dashboard, Recording, pengaturan koneksi, dan kelola seluruh akun pengguna.',
  Admin:
    'Akses Dashboard, Recording, dan pengaturan koneksi.',
  Operator:
    'Akses Dashboard dan Recording (putar & unduh file rekaman dari folder yang ditautkan).',
  Viewer:
    'Hanya melihat Dashboard dan daftar Recording dari folder yang ditautkan.',
};

interface FormState {
  name: string;
  username: string;
  email: string;
  unit: string;
  role: UserRole;
  password: string;
  confirmPassword: string;
  isActive: boolean;
  driveFolderInput: string;
  driveFolderName: string;
  driveFolderInput2: string;
  driveFolderName2: string;
  autoRefreshSeconds: number;
  storageLimitGb: number;
  useDriveQuota: boolean;
}

const EMPTY_FORM: FormState = {
  name: '',
  username: '',
  email: '',
  unit: 'Pusat',
  role: 'Operator',
  password: '',
  confirmPassword: '',
  isActive: true,
  driveFolderInput: '',
  driveFolderName: '',
  driveFolderInput2: '',
  driveFolderName2: '',
  autoRefreshSeconds: 0,
  storageLimitGb: 100,
  useDriveQuota: true,
};

export function UserManagementSection({
  users,
  activeUser,
  userStorageMode,
  connectionMode,
  accessToken,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onSwitchUser,
}: UserManagementSectionProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // OAuth Folder Picker inside Create/Edit Account
  const [pickerSlot, setPickerSlot] = useState<1 | 2 | 3 | null>(null);
  const [folders, setFolders] = useState<DriveFolderItem[]>([]);
  const [folderSearch, setFolderSearch] = useState('');
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);

  const canManageUsers =
    activeUser.role === 'Super Admin' || activeUser.role === 'Admin';

  const openCreateForm = () => {
    setFeedback(null);
    setEditingUser(null);
    setForm(EMPTY_FORM);
    setShowPassword(false);
    setPickerSlot(null);
    setShowForm(true);
  };

  const openEditForm = (user: AppUser) => {
    setFeedback(null);
    setEditingUser(user);
    setForm({
      name: user.name,
      username: user.username,
      email: user.email,
      unit: user.unit,
      role: user.role,
      password: '',
      confirmPassword: '',
      isActive: user.isActive,
      driveFolderInput: user.driveFolderInput || user.driveFolderId || '',
      driveFolderName: user.driveFolderName || '',
      driveFolderInput2: user.driveFolderInput2 || user.driveFolderId2 || '',
      driveFolderName2: user.driveFolderName2 || '',
      autoRefreshSeconds: user.autoRefreshSeconds ?? 0,
      storageLimitGb: user.storageLimitGb ?? 100,
      useDriveQuota: user.useDriveQuota ?? true,
    });
    setShowPassword(false);
    setPickerSlot(null);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingUser(null);
    setPickerSlot(null);
    setForm(EMPTY_FORM);
  };

  const handleLoadFolders = async (
    slot: 1 | 2 | 3,
    searchQuery = folderSearch
  ) => {
    if (!accessToken) {
      setFeedback({
        type: 'error',
        text: activeUser.role === 'Super Admin' ? 'Hubungkan akun Google OAuth terlebih dahulu di tab Koneksi Google Drive untuk memilih folder.' : 'Hubungkan akun terlebih dahulu di tab Koneksi Rekaman untuk memilih folder.',
      });
      return;
    }
    setPickerSlot(slot);
    setIsLoadingFolders(true);
    try {
      const list = await fetchDriveFolders(accessToken, searchQuery);
      setFolders(list);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : activeUser.role === 'Super Admin' ? 'Gagal memuat daftar folder Google Drive.' : 'Gagal memuat daftar folder rekaman.',
      });
    } finally {
      setIsLoadingFolders(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (form.password || !editingUser) {
      if (form.password !== form.confirmPassword) {
        setFeedback({
          type: 'error',
          text: 'Konfirmasi kata sandi tidak cocok.',
        });
        return;
      }
    }

    setIsSaving(true);
    try {
      if (editingUser) {
        await onUpdateUser(editingUser.id, {
          name: form.name,
          username: form.username,
          email: form.email,
          unit: form.unit,
          role: form.role,
          password: form.password ? form.password : undefined,
          isActive: form.isActive,
          driveFolderInput: form.driveFolderInput,
          driveFolderName: form.driveFolderName,
          driveFolderInput2: form.driveFolderInput2,
          driveFolderName2: form.driveFolderName2,
          autoRefreshSeconds: form.autoRefreshSeconds,
          storageLimitGb: form.storageLimitGb,
          useDriveQuota: form.useDriveQuota,
        });
        setFeedback({
          type: 'success',
          text: `Akun "${form.name.trim()}" dan tautan folder Drive berhasil disimpan ke database.`,
        });
      } else {
        await onCreateUser({
          name: form.name,
          username: form.username,
          email: form.email,
          unit: form.unit,
          role: form.role,
          password: form.password,
          isActive: form.isActive,
          driveFolderInput: form.driveFolderInput,
          driveFolderName: form.driveFolderName,
          driveFolderInput2: form.driveFolderInput2,
          driveFolderName2: form.driveFolderName2,
          autoRefreshSeconds: form.autoRefreshSeconds,
          storageLimitGb: form.storageLimitGb,
          useDriveQuota: form.useDriveQuota,
        });
        setFeedback({
          type: 'success',
          text: `Akun baru "${form.name.trim()}" (@${form.username.trim().toLowerCase()}) berhasil disimpan ke database.`,
        });
      }
      closeForm();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan akun.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (user: AppUser) => {
    setFeedback(null);
    setIsSaving(true);
    try {
      await onDeleteUser(user.id);
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        text: `Akun "${user.name}" berhasil dihapus dari database.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus akun.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const totalSuperAdmin = users.filter((u) => u.role === 'Super Admin').length;
  const totalActive = users.filter((u) => u.isActive).length;

  return (
    <div className="space-y-5">
      {/* Top Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Total Akun</p>
            <p className="text-xl font-extrabold text-slate-900">{users.length}</p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Super Admin</p>
            <p className="text-xl font-extrabold text-slate-900">
              {totalSuperAdmin}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Akun Aktif</p>
            <p className="text-xl font-extrabold text-slate-900">
              {totalActive}
            </p>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span>{activeUser.role === 'Super Admin' ? feedback.text : feedback.text.replaceAll(/Google Drive/gi, 'folder rekaman')}</span>
        </div>
      )}

      {/* Create / Edit Account Form */}
      {showForm && canManageUsers && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-[#2563EB]" />
              <h3 className="text-base font-bold text-slate-900">
                {editingUser ? `Edit Akun: ${editingUser.name}` : 'Buat Akun Baru'}
              </h3>
            </div>
            <button
              type="button"
              onClick={closeForm}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nama Lengkap / Nama Akun *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Contoh: Operator Shift 1"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
              <h4 className="text-xs font-bold text-slate-800">
                Auto-Refresh & Kapasitas Penyimpanan Akun
              </h4>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Pengaturan ini berlaku khusus untuk akun {form.name || 'ini'}.
                Peringatan kapasitas muncul saat pemakaian mencapai 80%.
              </p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Auto-Refresh Sinkronisasi
                  </label>
                  <select
                    value={form.autoRefreshSeconds}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        autoRefreshSeconds: Number(e.target.value),
                      }))
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                  >
                    <option value={0}>Manual (Klik tombol refresh)</option>
                    <option value={60}>Setiap 1 Menit</option>
                    <option value={300}>Setiap 5 Menit</option>
                    <option value={900}>Setiap 15 Menit</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Kapasitas Penyimpanan Target (GB)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={form.storageLimitGb}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        storageLimitGb: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <label className="sm:col-span-2 inline-flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.useDriveQuota}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, useDriveQuota: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]"
                  />
                  <span>
                    Gunakan kuota penyimpanan {activeUser.role === 'Super Admin' ? 'Google Drive' : 'akun'} yang terhubung
                  </span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Username *
              </label>
              <input
                type="text"
                required
                value={form.username}
                onChange={(e) =>
                  setForm((f) => ({ ...f, username: e.target.value }))
                }
                placeholder="Contoh: operator1"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Email
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) =>
                  setForm((f) => ({ ...f, email: e.target.value }))
                }
                placeholder="nama@instansi.go.id"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Unit / Lokasi
              </label>
              <input
                type="text"
                value={form.unit}
                onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                placeholder="Pusat / Nama Unit"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Role / Hak Akses *
              </label>
              <select
                value={form.role}
                onChange={(e) =>
                  setForm((f) => ({ ...f, role: e.target.value as UserRole }))
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              >
                {activeUser.role === 'Super Admin' && (
                  <option value="Super Admin">Super Admin</option>
                )}
                <option value="Admin">Admin</option>
                <option value="Operator">Operator</option>
                <option value="Viewer">Viewer</option>
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                {ROLE_DESCRIPTIONS[form.role]}
              </p>
            </div>

            <div className="flex items-center pt-5">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, isActive: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]"
                />
                <span>Akun Aktif (dapat login)</span>
              </label>
            </div>

            {/* Per-Account Google Drive Folder Binding */}
            <div className="sm:col-span-2 rounded-xl border border-blue-100 bg-blue-50/40 p-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-800">
                  Folder {activeUser.role === 'Super Admin' ? 'Google Drive' : 'Rekaman'} Khusus Akun Ini (Maks. 2 Folder)
                </label>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Saat akun ini login, sistem hanya menyinkronkan dan menampilkan
                  rekaman dari folder {activeUser.role === 'Super Admin' ? 'Google Drive' : 'rekaman'} yang ditautkan di bawah.
                </p>
              </div>

              {([1, 2] as const).map((slotNum) => {
                const inputKey = (['driveFolderInput', 'driveFolderInput2'] as const)[slotNum - 1];
                const nameKey = (['driveFolderName', 'driveFolderName2'] as const)[slotNum - 1];
                const currentInput = form[inputKey];
                const currentName = form[nameKey];
                const slotFolderId = extractFolderId(currentInput);

                return (
                  <div
                    key={slotNum}
                    className="rounded-xl border border-blue-100/80 bg-white/80 p-3"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        {(['Root (Utama)', 'Nonroot (Tambahan / Opsional)'] as const)[slotNum - 1]}
                      </span>
                      {slotFolderId && (
                        <a
                          href={`https://drive.google.com/drive/folders/${slotFolderId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] hover:underline"
                        >
                          <span>Buka Folder di Drive</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <div className="relative flex-1">
                            <Link2 className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                              type="text"
                              value={currentInput}
                              onChange={(e) => {
                                const val = e.target.value;
                                setForm((f) => ({
                                  ...f,
                                  [inputKey]: val,
                                  [nameKey]:
                                    extractFolderId(val) ===
                                      extractFolderId(f[inputKey])
                                      ? f[nameKey]
                                      : '',
                                }));
                              }}
                              placeholder={`Tempel link atau ID ${(['Root', 'Nonroot'] as const)[slotNum - 1]}`}
                              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                            />
                          </div>
                          {connectionMode === 'oauth' && accessToken && (
                            <button
                              type="button"
                              onClick={() => handleLoadFolders(slotNum, '')}
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                            >
                              <FolderOpen className="h-4 w-4 text-[#2563EB]" />
                              <span>Pilih</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <input
                          type="text"
                          value={currentName}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              [nameKey]: e.target.value,
                            }))
                          }
                          placeholder={`Nama ${(['Root', 'Nonroot'] as const)[slotNum - 1]} (opsional)`}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                    </div>

                    {slotFolderId && (
                      <div className="mt-1.5 text-[11px] text-slate-500">
                        ID Folder {slotNum}:{' '}
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">
                          {slotFolderId}
                        </code>
                      </div>
                    )}
                  </div>
                );
              })}

              {pickerSlot !== null && (
                <div className="rounded-xl border border-blue-200 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      Pilih {activeUser.role === 'Super Admin' ? 'Google Drive' : 'folder rekaman'} untuk Folder {pickerSlot}
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={folderSearch}
                        onChange={(e) => setFolderSearch(e.target.value)}
                        placeholder="Cari nama folder..."
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleLoadFolders(pickerSlot, folderSearch)
                        }
                        className="rounded-lg bg-[#2563EB] px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Cari
                      </button>
                      <button
                        type="button"
                        onClick={() => setPickerSlot(null)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600"
                      >
                        Tutup
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 max-h-44 space-y-1 overflow-y-auto">
                    {isLoadingFolders ? (
                      <div className="flex items-center gap-2 py-3 text-xs text-slate-500">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Memuat daftar folder...
                      </div>
                    ) : folders.length === 0 ? (
                      <p className="py-2 text-xs text-slate-500">
                        Tidak ada folder ditemukan.
                      </p>
                    ) : (
                      folders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => {
                            setForm((f) => pickerSlot === 1
                              ? { ...f, driveFolderInput: folder.id, driveFolderName: folder.name }
                              : pickerSlot === 2
                                ? { ...f, driveFolderInput2: folder.id, driveFolderName2: folder.name }
                                : { ...f, driveFolderInput2: folder.id, driveFolderName2: folder.name });
                            setPickerSlot(null);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition hover:bg-blue-50"
                        >
                          <span className="flex items-center gap-2 font-medium text-slate-800">
                            <Folder className="h-4 w-4 text-amber-500" />
                            {folder.name}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {folder.id}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {editingUser
                  ? 'Kata Sandi Baru (kosongkan jika tidak diubah)'
                  : 'Kata Sandi *'}
              </label>
              <div className="relative mt-1.5">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required={!editingUser}
                  value={form.password}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, password: e.target.value }))
                  }
                  placeholder="Minimal 4 karakter"
                  className="w-full rounded-xl border border-slate-200 py-2 pr-10 pl-3.5 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {editingUser
                  ? 'Konfirmasi Kata Sandi Baru'
                  : 'Konfirmasi Kata Sandi *'}
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required={!editingUser || Boolean(form.password)}
                value={form.confirmPassword}
                onChange={(e) =>
                  setForm((f) => ({ ...f, confirmPassword: e.target.value }))
                }
                placeholder="Ulangi kata sandi"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={closeForm}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>{editingUser ? 'Simpan Perubahan' : 'Buat Akun'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Users Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Daftar Akun Pengguna & Folder Rekaman
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${userStorageMode === 'mysql'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                  }`}
              >
                <Database className="h-3 w-3" />
                {userStorageMode === 'mysql'
                  ? 'Database SQL (jasvicall_db)'
                  : 'Penyimpanan Lokal'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Setiap akun hanya dapat mengakses folder {activeUser.role === 'Super Admin' ? 'Google Drive' : 'rekaman'} yang
              disambungkan pada akun tersebut
            </p>
          </div>

          {canManageUsers && (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
            >
              <UserPlus className="h-4 w-4" />
              <span>Tambah Akun</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-5 py-3">Pengguna</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Folder {activeUser.role === 'Super Admin' ? 'Google Drive' : 'Rekaman'}</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Dibuat</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((user) => {
                const isSelf = user.id === activeUser.id;
                const canEditTarget =
                  activeUser.role === 'Super Admin' ||
                  (activeUser.role === 'Admin' && user.role !== 'Super Admin');
                const isLastActiveSuperAdmin =
                  user.role === 'Super Admin' &&
                  users.filter((u) => u.role === 'Super Admin' && u.isActive)
                    .length <= 1;
                const canDeleteTarget =
                  canEditTarget && !isSelf && !isLastActiveSuperAdmin;

                return (
                  <tr key={user.id} className="transition hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${user.role === 'Super Admin'
                              ? 'bg-purple-100 text-purple-700'
                              : 'bg-blue-50 text-[#2563EB]'
                            }`}
                        >
                          {user.role === 'Super Admin' ? (
                            <Crown className="h-4 w-4" />
                          ) : (
                            user.name.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">
                              {user.name}
                            </span>
                            {isSelf && (
                              <span className="rounded-md bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-[#2563EB]">
                                Sedang Aktif
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400">
                            {user.unit}
                            {user.email ? ` • ${user.email}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 font-mono text-xs text-slate-700">
                      @{user.username}
                    </td>

                    <td className="px-4 py-3.5">
                      {(() => {
                        const userFolders = getUserDriveFolders(user);
                        if (userFolders.length === 0) {
                          return (
                            <span className="inline-flex rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                              Belum ditautkan
                            </span>
                          );
                        }
                        return (
                          <div className="max-w-[230px] space-y-1.5">
                            {userFolders.map((slot, idx) => (
                              <div key={`${slot.folderId}-${idx}`}>
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                                  <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                  <span className="truncate">
                                    {slot.folderName || `Folder ${idx + 1}`}
                                  </span>
                                </div>
                                <div className="truncate pl-5 font-mono text-[11px] text-slate-400">
                                  {slot.folderId}
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ROLE_STYLES[user.role]}`}
                      >
                        {user.role === 'Super Admin' && (
                          <ShieldCheck className="h-3 w-3" />
                        )}
                        {user.role}
                      </span>
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${user.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                          }`}
                      >
                        {user.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {formatDateMediumID(new Date(user.createdAt))}
                    </td>

                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {activeUser.role === 'Super Admin' &&
                          !isSelf &&
                          user.isActive && (
                            <button
                              type="button"
                              onClick={() => onSwitchUser(user.id)}
                              title="Masuk sebagai akun ini"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                            >
                              <LogIn className="h-3.5 w-3.5" />
                              <span>Pakai</span>
                            </button>
                          )}

                        {canEditTarget && (
                          <button
                            type="button"
                            onClick={() => openEditForm(user)}
                            title="Edit akun & folder Drive"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}

                        {canDeleteTarget &&
                          (confirmDeleteId === user.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDelete(user)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(user.id)}
                              title="Hapus akun"
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 transition hover:bg-rose-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
