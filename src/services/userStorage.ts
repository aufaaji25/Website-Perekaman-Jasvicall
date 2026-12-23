import type {
  AppUser,
  CreateUserInput,
  UpdateUserInput,
  UserDriveFolderSlot,
} from '../types/user.ts';
import { extractFolderId, extractResourceKey } from './settingsStorage.ts';

const USERS_STORAGE_KEY = 'jasvicall_users_v1';
const ACTIVE_USER_ID_KEY = 'jasvicall_active_user_id_v1';
const USERS_API_URL = './users-api.php';

export const DEFAULT_SUPER_ADMIN: AppUser = {
  id: 'user-superadmin-default',
  username: 'superadmin',
  name: 'Super Admin',
  email: 'superadmin@jasvicall.local',
  unit: 'Pusat',
  role: 'Super Admin',
  password: 'admin123',
  isActive: true,
  driveFolderInput: '',
  driveFolderId: '',
  driveFolderName: '',
  driveResourceKey: '',
  driveFolderInput2: '',
  driveFolderId2: '',
  driveFolderName2: '',
  driveResourceKey2: '',
  autoRefreshSeconds: 0,
  storageLimitGb: 100,
  useDriveQuota: true,
  createdAt: '2025-05-11T00:00:00.000Z',
};

export function getUserDriveFolders(user: AppUser): UserDriveFolderSlot[] {
  const slots: UserDriveFolderSlot[] = [];
  if (user.driveFolderId?.trim()) {
    slots.push({
      slotNumber: 1,
      folderInput: user.driveFolderInput || user.driveFolderId,
      folderId: user.driveFolderId.trim(),
      folderName: user.driveFolderName?.trim() || '',
      resourceKey: user.driveResourceKey || '',
    });
  }
  if (
    user.driveFolderId2?.trim() &&
    user.driveFolderId2.trim() !== user.driveFolderId?.trim()
  ) {
    slots.push({
      slotNumber: 2,
      folderInput: user.driveFolderInput2 || user.driveFolderId2,
      folderId: user.driveFolderId2.trim(),
      folderName: user.driveFolderName2?.trim() || '',
      resourceKey: user.driveResourceKey2 || '',
    });
  }
  return slots;
}

function sanitizeUsers(users: AppUser[]): AppUser[] {
  const cleaned = users
    .filter(
      (u) =>
        u.id !== 'user-superadmin-lpnyogya' &&
        u.username.toLowerCase() !== 'lpnyogya'
    )
    .map((u) => {
      const folderInput = u.driveFolderInput ?? u.driveFolderId ?? '';
      const folderInput2 = u.driveFolderInput2 ?? u.driveFolderId2 ?? '';
      return {
        ...u,
        driveFolderInput: folderInput,
        driveFolderId: u.driveFolderId || extractFolderId(folderInput),
        driveFolderName: u.driveFolderName ?? '',
        driveResourceKey: u.driveResourceKey || extractResourceKey(folderInput),
        driveFolderInput2: folderInput2,
        driveFolderId2: u.driveFolderId2 || extractFolderId(folderInput2),
        driveFolderName2: u.driveFolderName2 ?? '',
        driveResourceKey2:
          u.driveResourceKey2 || extractResourceKey(folderInput2),
        autoRefreshSeconds: Math.max(0, Number(u.autoRefreshSeconds ?? 0)),
        storageLimitGb: Math.max(1, Number(u.storageLimitGb ?? 100)),
        useDriveQuota: u.useDriveQuota !== false,
      };
    });

  const hasActiveSuperAdmin = cleaned.some(
    (u) => u.role === 'Super Admin' && u.isActive
  );
  if (!hasActiveSuperAdmin) {
    return [DEFAULT_SUPER_ADMIN, ...cleaned];
  }
  return cleaned;
}

export function loadUsers(): AppUser[] {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) {
      const initial = [DEFAULT_SUPER_ADMIN];
      saveUsers(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as AppUser[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const initial = [DEFAULT_SUPER_ADMIN];
      saveUsers(initial);
      return initial;
    }
    const sanitized = sanitizeUsers(parsed);
    if (sanitized.length !== parsed.length) {
      saveUsers(sanitized);
    }
    return sanitized;
  } catch {
    return [DEFAULT_SUPER_ADMIN];
  }
}

export function saveUsers(users: AppUser[]): void {
  // Never persist raw passwords back if received from SQL; keep local cache clean
  localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
}

export function loadActiveUserId(users: AppUser[]): string {
  try {
    const stored = localStorage.getItem(ACTIVE_USER_ID_KEY);
    if (stored && users.some((u) => u.id === stored && u.isActive)) {
      return stored;
    }
  } catch {
    // ignore
  }
  const fallback =
    users.find((u) => u.role === 'Super Admin' && u.isActive) ??
    users.find((u) => u.isActive) ??
    DEFAULT_SUPER_ADMIN;
  return fallback.id;
}

export function saveActiveUserId(userId: string): void {
  localStorage.setItem(ACTIVE_USER_ID_KEY, userId);
}

export function createUserAccount(
  users: AppUser[],
  input: CreateUserInput
): { users: AppUser[]; created: AppUser } {
  const cleanUsername = input.username.trim().toLowerCase();
  const cleanName = input.name.trim();
  if (!cleanUsername) {
    throw new Error('Username wajib diisi.');
  }
  if (!/^[a-z0-9._-]+$/.test(cleanUsername)) {
    throw new Error(
      'Username hanya boleh berisi huruf kecil, angka, titik, garis bawah, atau tanda hubung.'
    );
  }
  if (!cleanName) {
    throw new Error('Nama akun wajib diisi.');
  }
  if (!input.password || input.password.length < 4) {
    throw new Error('Kata sandi minimal 4 karakter.');
  }
  if (users.some((u) => u.username.toLowerCase() === cleanUsername)) {
    throw new Error(`Username "${cleanUsername}" sudah digunakan.`);
  }

  const driveFolderInput = (input.driveFolderInput ?? '').trim();
  const driveFolderId = extractFolderId(driveFolderInput);
  const driveResourceKey = extractResourceKey(driveFolderInput);

  const driveFolderInput2 = (input.driveFolderInput2 ?? '').trim();
  const driveFolderId2 = extractFolderId(driveFolderInput2);
  const driveResourceKey2 = extractResourceKey(driveFolderInput2);

  const created: AppUser = {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    username: cleanUsername,
    name: cleanName,
    email: input.email.trim(),
    unit: input.unit.trim() || 'Pusat',
    role: input.role,
    password: input.password,
    isActive: input.isActive,
    driveFolderInput,
    driveFolderId,
    driveFolderName: (input.driveFolderName ?? '').trim(),
    driveResourceKey,
    driveFolderInput2,
    driveFolderId2,
    driveFolderName2: (input.driveFolderName2 ?? '').trim(),
    driveResourceKey2,
    autoRefreshSeconds: Math.max(0, Number(input.autoRefreshSeconds ?? 0)),
    storageLimitGb: Math.max(1, Number(input.storageLimitGb ?? 100)),
    useDriveQuota: input.useDriveQuota !== false,
    createdAt: new Date().toISOString(),
  };

  const next = [...users, created];
  saveUsers(next);
  return { users: next, created };
}

export function updateUserAccount(
  users: AppUser[],
  userId: string,
  updates: UpdateUserInput
): AppUser[] {
  const target = users.find((u) => u.id === userId);
  if (!target) {
    throw new Error('Akun pengguna tidak ditemukan.');
  }

  const cleanUsername = updates.username.trim().toLowerCase();
  const cleanName = updates.name.trim();
  if (!cleanUsername) {
    throw new Error('Username wajib diisi.');
  }
  if (!/^[a-z0-9._-]+$/.test(cleanUsername)) {
    throw new Error(
      'Username hanya boleh berisi huruf kecil, angka, titik, garis bawah, atau tanda hubung.'
    );
  }
  if (!cleanName) {
    throw new Error('Nama akun wajib diisi.');
  }
  if (
    users.some(
      (u) => u.id !== userId && u.username.toLowerCase() === cleanUsername
    )
  ) {
    throw new Error(`Username "${cleanUsername}" sudah digunakan akun lain.`);
  }
  if (updates.password && updates.password.length < 4) {
    throw new Error('Kata sandi baru minimal 4 karakter.');
  }

  const remainingActiveSuperAdmins = users.filter(
    (u) => u.id !== userId && u.role === 'Super Admin' && u.isActive
  ).length;
  if (
    target.role === 'Super Admin' &&
    remainingActiveSuperAdmins === 0 &&
    (updates.role !== 'Super Admin' || !updates.isActive)
  ) {
    throw new Error('Minimal harus ada 1 akun Super Admin yang aktif.');
  }

  const driveFolderInput = (updates.driveFolderInput ?? '').trim();
  const driveFolderId = extractFolderId(driveFolderInput);
  const driveResourceKey = extractResourceKey(driveFolderInput);
  const folderChanged = driveFolderId !== target.driveFolderId;

  const driveFolderInput2 = (
    updates.driveFolderInput2 ?? target.driveFolderInput2 ?? ''
  ).trim();
  const driveFolderId2 = extractFolderId(driveFolderInput2);
  const driveResourceKey2 = extractResourceKey(driveFolderInput2);
  const folderChanged2 = driveFolderId2 !== (target.driveFolderId2 ?? '');

  const next = users.map((u) => {
    if (u.id !== userId) return u;
    return {
      ...u,
      username: cleanUsername,
      name: cleanName,
      email: updates.email.trim(),
      unit: updates.unit.trim() || 'Pusat',
      role: updates.role,
      isActive: updates.isActive,
      password: updates.password ? updates.password : u.password,
      driveFolderInput,
      driveFolderId,
      driveFolderName:
        updates.driveFolderName !== undefined
          ? updates.driveFolderName.trim()
          : folderChanged
            ? ''
            : u.driveFolderName,
      driveResourceKey,
      driveFolderInput2,
      driveFolderId2,
      driveFolderName2:
        updates.driveFolderName2 !== undefined
          ? updates.driveFolderName2.trim()
          : folderChanged2
            ? ''
            : u.driveFolderName2 ?? '',
      driveResourceKey2,
      autoRefreshSeconds: Math.max(0, Number(updates.autoRefreshSeconds ?? 0)),
      storageLimitGb: Math.max(1, Number(updates.storageLimitGb ?? 100)),
      useDriveQuota: updates.useDriveQuota !== false,
    };
  });

  saveUsers(next);
  return next;
}

export function deleteUserAccount(
  users: AppUser[],
  userId: string,
  activeUserId: string
): AppUser[] {
  const target = users.find((u) => u.id === userId);
  if (!target) {
    throw new Error('Akun tidak ditemukan.');
  }
  if (target.id === activeUserId) {
    throw new Error('Tidak dapat menghapus akun yang sedang aktif login.');
  }
  const remainingActiveSuperAdmins = users.filter(
    (u) => u.id !== userId && u.role === 'Super Admin' && u.isActive
  ).length;
  if (target.role === 'Super Admin' && remainingActiveSuperAdmins === 0) {
    throw new Error('Minimal harus ada 1 akun Super Admin yang aktif.');
  }

  const next = users.filter((u) => u.id !== userId);
  saveUsers(next);
  return next;
}

export function authenticateUser(
  users: AppUser[],
  username: string,
  password: string
): AppUser {
  const cleanUsername = username.trim().toLowerCase();
  const found = users.find((u) => u.username.toLowerCase() === cleanUsername);
  if (!found || found.password !== password) {
    throw new Error('Username atau kata sandi salah.');
  }
  if (!found.isActive) {
    throw new Error('Akun ini sedang dinonaktifkan. Hubungi Super Admin.');
  }
  return found;
}

export function resetUsersToDefault(): {
  users: AppUser[];
  activeUserId: string;
} {
  const initial = [DEFAULT_SUPER_ADMIN];
  saveUsers(initial);
  saveActiveUserId(DEFAULT_SUPER_ADMIN.id);
  return { users: initial, activeUserId: DEFAULT_SUPER_ADMIN.id };
}

class SqlEndpointUnavailableError extends Error {}

async function callUsersApi<T>(
  action: string,
  payload?: unknown
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${USERS_API_URL}?action=${encodeURIComponent(action)}`, {
      method: payload !== undefined ? 'POST' : 'GET',
      headers:
        payload !== undefined
          ? { 'Content-Type': 'application/json' }
          : undefined,
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
  } catch {
    throw new SqlEndpointUnavailableError('Endpoint SQL tidak terjangkau.');
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new SqlEndpointUnavailableError('Endpoint SQL tidak tersedia.');
  }

  const data = (await res.json()) as T & { error?: string };
  if (!res.ok || data.error) {
    throw new Error(data.error || `SQL API error (HTTP ${res.status}).`);
  }
  return data;
}

export async function syncAndLoadUsersFromSql(
  localUsers: AppUser[]
): Promise<{ users: AppUser[]; isSql: boolean }> {
  try {
    const hasLocalExtras = localUsers.some(
      (u) =>
        u.id !== DEFAULT_SUPER_ADMIN.id || Boolean(u.driveFolderId.trim())
    );
    const data = hasLocalExtras
      ? await callUsersApi<{ users: AppUser[] }>('sync_local', {
          users: localUsers,
        })
      : await callUsersApi<{ users: AppUser[] }>('list');
    saveUsers(data.users);
    return { users: data.users, isSql: true };
  } catch (err) {
    if (err instanceof SqlEndpointUnavailableError) {
      return { users: localUsers, isSql: false };
    }
    throw err;
  }
}

export async function createUserInSql(
  localUsers: AppUser[],
  input: CreateUserInput
): Promise<{ users: AppUser[]; created: AppUser; isSql: boolean }> {
  try {
    const data = await callUsersApi<{ users: AppUser[]; user: AppUser }>(
      'create',
      input
    );
    saveUsers(data.users);
    return { users: data.users, created: data.user, isSql: true };
  } catch (err) {
    if (err instanceof SqlEndpointUnavailableError) {
      const localRes = createUserAccount(localUsers, input);
      return { ...localRes, isSql: false };
    }
    throw err;
  }
}

export async function updateUserInSql(
  localUsers: AppUser[],
  userId: string,
  updates: UpdateUserInput
): Promise<{ users: AppUser[]; isSql: boolean }> {
  try {
    const data = await callUsersApi<{ users: AppUser[] }>('update', {
      id: userId,
      ...updates,
    });
    saveUsers(data.users);
    return { users: data.users, isSql: true };
  } catch (err) {
    if (err instanceof SqlEndpointUnavailableError) {
      return { users: updateUserAccount(localUsers, userId, updates), isSql: false };
    }
    throw err;
  }
}

export async function deleteUserInSql(
  localUsers: AppUser[],
  userId: string,
  activeUserId: string
): Promise<{ users: AppUser[]; isSql: boolean }> {
  try {
    const data = await callUsersApi<{ users: AppUser[] }>('delete', {
      id: userId,
      activeUserId,
    });
    saveUsers(data.users);
    return { users: data.users, isSql: true };
  } catch (err) {
    if (err instanceof SqlEndpointUnavailableError) {
      return {
        users: deleteUserAccount(localUsers, userId, activeUserId),
        isSql: false,
      };
    }
    throw err;
  }
}

export async function loginUserInSql(
  localUsers: AppUser[],
  username: string,
  password: string
): Promise<{ user: AppUser; isSql: boolean }> {
  try {
    const data = await callUsersApi<{ user: AppUser }>('login', {
      username,
      password,
    });
    return { user: data.user, isSql: true };
  } catch (err) {
    if (err instanceof SqlEndpointUnavailableError) {
      return {
        user: authenticateUser(localUsers, username, password),
        isSql: false,
      };
    }
    throw err;
  }
}

export async function resetUsersInSql(): Promise<{
  users: AppUser[];
  activeUserId: string;
  isSql: boolean;
}> {
  try {
    const data = await callUsersApi<{ users: AppUser[] }>('reset', {});
    saveUsers(data.users);
    const activeId = data.users[0]?.id ?? DEFAULT_SUPER_ADMIN.id;
    saveActiveUserId(activeId);
    return { users: data.users, activeUserId: activeId, isSql: true };
  } catch (err) {
    if (err instanceof SqlEndpointUnavailableError) {
      return { ...resetUsersToDefault(), isSql: false };
    }
    throw err;
  }
}
