import type { DriveSettings, DriveUserProfile } from '../types/recording';

const SETTINGS_STORAGE_KEY = 'jasvicall_drive_settings_v1';
const TOKEN_STORAGE_KEY = 'jasvicall_drive_oauth_token_v1';
const PROFILE_STORAGE_KEY = 'jasvicall_drive_user_profile_v1';
const SETTINGS_API_URL = './settings-api.php';

export const DEFAULT_SETTINGS: DriveSettings = {
  mode: 'none',
  clientId: '',
  apiKey: '',
  appsScriptUrl: '',
  folderInput: '',
  folderId: '',
  folderName: '',
  resourceKey: '',
  includeSubfolders: true,
  allowedExtensions: ['.mp3', '.wav', '.m4a', '.mp4a', '.mp4', '.ogg', '.aac', '.webm', '.flac'],
  autoRefreshSeconds: 0,
  organizationName: 'LPN YOGYAKARTA',
  appName: 'JASVICALL',
  appSubtitle: 'RECORDER',
  storageLimitGb: 100,
  useDriveQuota: true,
};

export function extractFolderId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  // Match https://drive.google.com/drive/folders/<ID> or /u/0/folders/<ID>
  const foldersMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (foldersMatch?.[1]) {
    return foldersMatch[1];
  }

  // Match ?id=<ID> or &id=<ID>
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) {
    return idParamMatch[1];
  }

  // Strip accidental trailing query/slash if raw ID was pasted with extra chars
  return trimmed.replace(/^\/+|\/+$/g, '').split('?')[0];
}

export function extractResourceKey(input: string): string {
  const match = input.trim().match(/[?&]resourcekey=([a-zA-Z0-9_-]+)/i);
  return match?.[1] ?? '';
}

export function loadSettings(): DriveSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Omit<Partial<DriveSettings>, 'mode'> & {
      mode?: string;
    };
    const normalizedMode =
      parsed.mode === 'demo' || !parsed.mode
        ? 'none'
        : (parsed.mode as DriveSettings['mode']);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      mode: normalizedMode,
      allowedExtensions:
        Array.isArray(parsed.allowedExtensions) && parsed.allowedExtensions.length > 0
          ? Array.from(new Set([...parsed.allowedExtensions, '.mp4']))
          : DEFAULT_SETTINGS.allowedExtensions,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: DriveSettings): void {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}

export function clearAllStoredData(): void {
  localStorage.removeItem(SETTINGS_STORAGE_KEY);
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  sessionStorage.removeItem(PROFILE_STORAGE_KEY);
}

class SqlSettingsEndpointUnavailableError extends Error {}

async function callSettingsApi<T>(
  action: string,
  payload?: unknown
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(
      `${SETTINGS_API_URL}?action=${encodeURIComponent(action)}`,
      {
        method: payload !== undefined ? 'POST' : 'GET',
        headers:
          payload !== undefined
            ? { 'Content-Type': 'application/json' }
            : undefined,
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      }
    );
  } catch {
    throw new SqlSettingsEndpointUnavailableError(
      'Endpoint SQL pengaturan tidak terjangkau.'
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new SqlSettingsEndpointUnavailableError(
      'Endpoint SQL pengaturan tidak tersedia.'
    );
  }

  const data = (await res.json()) as T & { error?: string };
  if (!res.ok || data.error) {
    throw new Error(data.error || `SQL Settings API error (HTTP ${res.status}).`);
  }
  return data;
}

export async function syncAndLoadSettingsFromSql(
  localSettings: DriveSettings
): Promise<{ settings: DriveSettings; isSql: boolean }> {
  try {
    const hasLocalConfig = localSettings.mode !== 'none';
    const data = hasLocalConfig
      ? await callSettingsApi<{ settings: DriveSettings }>('sync_local', localSettings)
      : await callSettingsApi<{ settings: DriveSettings }>('get');
    const normalized: DriveSettings = {
      ...DEFAULT_SETTINGS,
      ...data.settings,
    };
    saveSettings(normalized);
    return { settings: normalized, isSql: true };
  } catch (err) {
    if (err instanceof SqlSettingsEndpointUnavailableError) {
      return { settings: localSettings, isSql: false };
    }
    throw err;
  }
}

export async function saveSettingsInSql(
  next: DriveSettings
): Promise<{ settings: DriveSettings; isSql: boolean }> {
  saveSettings(next);
  try {
    const data = await callSettingsApi<{ settings: DriveSettings }>('save', next);
    const normalized: DriveSettings = {
      ...DEFAULT_SETTINGS,
      ...data.settings,
    };
    saveSettings(normalized);
    return { settings: normalized, isSql: true };
  } catch (err) {
    if (err instanceof SqlSettingsEndpointUnavailableError) {
      return { settings: next, isSql: false };
    }
    throw err;
  }
}

export async function resetSettingsInSql(): Promise<{
  settings: DriveSettings;
  isSql: boolean;
}> {
  try {
    const data = await callSettingsApi<{ settings: DriveSettings }>('reset', {});
    const normalized: DriveSettings = {
      ...DEFAULT_SETTINGS,
      ...data.settings,
    };
    saveSettings(normalized);
    return { settings: normalized, isSql: true };
  } catch (err) {
    if (err instanceof SqlSettingsEndpointUnavailableError) {
      saveSettings(DEFAULT_SETTINGS);
      return { settings: DEFAULT_SETTINGS, isSql: false };
    }
    throw err;
  }
}

export interface StoredOAuthToken {
  accessToken: string;
  expiresAt: number;
}

export function saveOAuthToken(accessToken: string, expiresInSeconds: number): void {
  const payload: StoredOAuthToken = {
    accessToken,
    expiresAt: Date.now() + Math.max(expiresInSeconds - 60, 60) * 1000,
  };
  sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(payload));
}

export function loadOAuthToken(): string | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredOAuthToken;
    if (!parsed.accessToken || Date.now() >= parsed.expiresAt) {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      return null;
    }
    return parsed.accessToken;
  } catch {
    return null;
  }
}

export function clearOAuthSession(): void {
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  sessionStorage.removeItem(PROFILE_STORAGE_KEY);
}

export function saveUserProfile(profile: DriveUserProfile): void {
  sessionStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
}

export function loadUserProfile(): DriveUserProfile | null {
  try {
    const raw = sessionStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as DriveUserProfile;
  } catch {
    return null;
  }
}
