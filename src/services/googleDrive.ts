import type {
  AudioFormatGroup,
  DriveFolderItem,
  DriveSettings,
  DriveStorageQuota,
  DriveUserProfile,
  RecordingItem,
} from '../types/recording';
import type { UserDriveFolderSlot } from '../types/user';
import { extractFolderId, extractResourceKey } from './settingsStorage.ts';

interface GoogleCodeResponse {
  code?: string;
  error?: string;
  error_description?: string;
}

interface OAuthTokenResponse {
  accessToken: string;
  expiresIn: number;
}

async function callOAuthApi(
  action: 'refresh' | 'disconnect',
  activeUserId: string
): Promise<OAuthTokenResponse | { disconnected: boolean }> {
  const response = await fetch(`./oauth-api.php?action=${action}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({ origin: window.location.origin, activeUserId }),
  });
  const payload = (await response.json()) as OAuthTokenResponse & {
    error?: string;
    disconnected?: boolean;
  };
  if (!response.ok) {
    throw new Error(payload.error || `Permintaan OAuth gagal (HTTP ${response.status}).`);
  }
  return payload;
}

export async function refreshGoogleOAuthToken(
  activeUserId: string
): Promise<OAuthTokenResponse> {
  return (await callOAuthApi('refresh', activeUserId)) as OAuthTokenResponse;
}

export async function disconnectGoogleOAuth(activeUserId: string): Promise<void> {
  await callOAuthApi('disconnect', activeUserId);
}

interface GoogleCodeClient {
  requestCode: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initCodeClient: (config: {
            client_id: string;
            scope: string;
            ux_mode: 'popup';
            select_account: boolean;
            callback: (response: GoogleCodeResponse) => void;
            error_callback?: (error: { type: string; message?: string }) => void;
          }) => GoogleCodeClient;
        };
      };
    };
  }
}

interface DriveApiFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  parents?: string[];
  destinationNumber?: string;
  folderDate?: string;
  folderPath?: string;
  webViewLink?: string;
  webContentLink?: string;
}

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

export const APPS_SCRIPT_TEMPLATE = `function doGet(e) {
  var folderId = (e && e.parameter && e.parameter.folderId) ? e.parameter.folderId : 'GANTI_DENGAN_FOLDER_ID';
  var root = DriveApp.getFolderById(folderId);
  var result = [];

  function scanFolder(folder, depth) {
    var files = folder.getFiles();
    while (files.hasNext()) {
      var file = files.next();
      var mime = file.getMimeType() || '';
      var name = file.getName() || '';
      if (mime.indexOf('audio/') === 0 || mime === 'video/mp4' || /\\.(mp3|wav|m4a|mp4|ogg|aac|webm|flac)$/i.test(name)) {
        result.push({
          id: file.getId(),
          name: name,
          mimeType: mime,
          size: file.getSize(),
          createdTime: file.getDateCreated().toISOString(),
          modifiedTime: file.getLastUpdated().toISOString(),
          webViewLink: file.getUrl()
        });
      }
    }
    if (depth < 5) {
      var subs = folder.getFolders();
      while (subs.hasNext()) {
        scanFolder(subs.next(), depth + 1);
      }
    }
  }

  scanFolder(root, 0);

  return ContentService
    .createTextOutput(JSON.stringify({
      folderName: root.getName(),
      storageQuota: {
        limitBytes: DriveApp.getStorageLimit(),
        usageBytes: DriveApp.getStorageUsed()
      },
      files: result
    }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

async function ensureGsiLoaded(): Promise<void> {
  if (window.google?.accounts?.oauth2) return;

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      let attempts = 0;
      const timer = window.setInterval(() => {
        attempts += 1;
        if (window.google?.accounts?.oauth2) {
          window.clearInterval(timer);
          resolve();
        } else if (attempts > 40) {
          window.clearInterval(timer);
          reject(
            new Error(
              'Google Identity Services gagal dimuat. Periksa koneksi internet Anda.'
            )
          );
        }
      }, 150);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Gagal memuat library Google Identity Services.'));
    document.head.appendChild(script);
  });
}

export async function requestGoogleOAuthToken(
  clientId: string,
  activeUserId: string
): Promise<OAuthTokenResponse> {
  const cleanClientId = clientId.trim();
  if (!cleanClientId) {
    throw new Error('Google OAuth Client ID wajib diisi terlebih dahulu.');
  }
  if (!cleanClientId.endsWith('.apps.googleusercontent.com')) {
    throw new Error(
      'Client ID tidak valid. Gunakan OAuth Client ID bertipe Web application dari Google Cloud Console.'
    );
  }
  if (!activeUserId.trim()) {
    throw new Error('Login Super Admin diperlukan sebelum menghubungkan OAuth.');
  }

  await ensureGsiLoaded();

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth2 client belum siap. Coba muat ulang halaman.');
  }

  return new Promise((resolve, reject) => {
    const client = oauth2.initCodeClient({
      client_id: cleanClientId,
      scope: OAUTH_SCOPES,
      ux_mode: 'popup',
      select_account: true,
      callback: async (response) => {
        if (response.error || !response.code) {
          reject(
            new Error(
              response.error_description ||
                response.error ||
                'Autentikasi Google dibatalkan atau gagal.'
            )
          );
          return;
        }
        try {
          const tokenResponse = await fetch('./oauth-api.php?action=exchange_code', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({
              code: response.code,
              redirectUri: window.location.origin,
              activeUserId,
            }),
          });
          const payload = (await tokenResponse.json()) as OAuthTokenResponse & {
            error?: string;
          };
          if (!tokenResponse.ok || payload.error || !payload.accessToken) {
            throw new Error(
              payload.error ||
                `Pertukaran OAuth gagal (HTTP ${tokenResponse.status}).`
            );
          }
          resolve(payload);
        } catch (error) {
          reject(
            error instanceof Error
              ? error
              : new Error('Gagal menukar authorization code.')
          );
        }
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.message ||
              'Popup login Google ditutup atau diblokir oleh browser.'
          )
        );
      },
    });

    client.requestCode();
  });
}

export async function fetchGoogleUserProfile(
  accessToken: string
): Promise<DriveUserProfile> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('Gagal mengambil profil akun Google.');
  }
  const data = (await res.json()) as {
    name?: string;
    email?: string;
    picture?: string;
  };
  return {
    name: data.name || 'Pengguna Google',
    email: data.email || '-',
    picture: data.picture,
  };
}

export async function fetchDriveAboutQuota(
  accessToken: string
): Promise<DriveStorageQuota | null> {
  const res = await fetch(
    `${DRIVE_API_BASE}/about?fields=storageQuota,user`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    storageQuota?: {
      limit?: string;
      usage?: string;
      usageInDrive?: string;
    };
  };
  if (!data.storageQuota) return null;
  return {
    limitBytes: Number(data.storageQuota.limit || 0),
    usageBytes: Number(data.storageQuota.usage || 0),
    usageInDriveBytes: Number(data.storageQuota.usageInDrive || 0),
  };
}

export async function fetchDriveFolders(
  accessToken: string,
  queryText = ''
): Promise<DriveFolderItem[]> {
  const escaped = queryText.trim().replace(/'/g, "\\'");
  const qParts = [
    "mimeType = 'application/vnd.google-apps.folder'",
    'trashed = false',
  ];
  if (escaped) {
    qParts.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id, name, modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '50',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Gagal memuat daftar folder Google Drive: ${errBody}`);
  }
  const data = (await res.json()) as { files?: DriveFolderItem[] };
  return data.files ?? [];
}

async function fetchFolderName(
  folderId: string,
  auth: { accessToken?: string | null; apiKey?: string; resourceKey?: string }
): Promise<string | undefined> {
  try {
    const params = new URLSearchParams({
      fields: 'id, name',
      supportsAllDrives: 'true',
    });
    const headers: Record<string, string> = {};
    if (auth.accessToken) {
      headers.Authorization = `Bearer ${auth.accessToken}`;
    } else if (auth.apiKey) {
      params.set('key', auth.apiKey);
    }
    if (auth.resourceKey) {
      headers['X-Goog-Drive-Resource-Keys'] = `${folderId}/${auth.resourceKey}`;
    }

    const res = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?${params.toString()}`,
      { headers }
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as { name?: string };
    return data.name;
  } catch {
    return undefined;
  }
}

export function detectAudioFormatGroup(
  filename: string,
  mimeType = ''
): AudioFormatGroup {
  const lower = filename.toLowerCase();
  const lowerMime = mimeType.toLowerCase();
  if (lower.endsWith('.mp4') || lowerMime === 'video/mp4') return 'MP4';
  if (
    lower.endsWith('.mp3') || lowerMime.includes('mpeg') ||
    lower.endsWith('.wav') || lowerMime.includes('wav') ||
    lower.endsWith('.m4a') || lower.endsWith('.mp4a') || lowerMime.includes('m4a') || lowerMime === 'audio/mp4'
  ) {
    return 'Lainnya';
  }
  return 'GSM';
}

function isAllowedAudioFile(
  file: DriveApiFile,
  allowedExtensions: string[]
): boolean {
  if (file.mimeType === 'application/vnd.google-apps.folder') return false;
  const lowerName = file.name.toLowerCase();
  const lowerMime = (file.mimeType || '').toLowerCase();
  const hasAllowedExt = allowedExtensions.some((ext) =>
    lowerName.endsWith(ext.toLowerCase())
  );
  return (
    lowerMime.startsWith('audio/') ||
    lowerMime === 'video/mp4' ||
    lowerMime === 'video/webm' ||
    hasAllowedExt
  );
}

function extractDestinationNumberFromPath(
  pathParts: string[],
  filename: string
): string | undefined {
  for (let i = pathParts.length - 1; i >= 0; i--) {
    const part = pathParts[i].trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(part)) continue;
    if (/^\+?[\d\s-]{5,20}$/.test(part)) return part;
    const m = part.match(/((?:\+?62|0)\d{6,14})/);
    if (m?.[1]) return m[1];
  }
  const fileMatch = filename.match(/((?:\+?62|0)\d{6,14})/);
  return fileMatch?.[1];
}

function mapDriveFileToRecording(
  file: DriveApiFile,
  extra?: {
    streamUrl?: string;
    durationSeconds?: number;
    pathParts?: string[];
  }
): RecordingItem {
  const sizeBytes = Number(file.size || 0);
  const createdTime =
    file.createdTime || file.modifiedTime || new Date().toISOString();
  const modifiedTime = file.modifiedTime || createdTime;

  const estimatedDuration =
    extra?.durationSeconds ??
    (sizeBytes > 0 ? Math.max(3, Math.round(sizeBytes / 16000)) : undefined);

  const pathParts = extra?.pathParts ?? [];
  const folderDateFromPath = pathParts.find((p) => /^\d{4}-\d{2}-\d{2}$/.test(p));
  const folderDate =
    file.folderDate || folderDateFromPath || createdTime.slice(0, 10);
  const destinationNumber =
    file.destinationNumber ||
    extractDestinationNumberFromPath(pathParts, file.name);
  const folderPath =
    file.folderPath || (pathParts.length > 0 ? pathParts.join(' / ') : undefined);

  return {
    id: file.id,
    name: file.name,
    formatGroup: detectAudioFormatGroup(file.name, file.mimeType),
    mimeType: file.mimeType || 'audio/mpeg',
    sizeBytes,
    durationSeconds: estimatedDuration,
    createdTime,
    modifiedTime,
    destinationNumber,
    folderDate,
    folderPath,
    webViewLink: file.webViewLink,
    webContentLink: file.webContentLink,
    streamUrl: extra?.streamUrl,
    source: 'google_drive',
  };
}

async function listDriveFilesWithQuery(
  query: string,
  auth: {
    accessToken?: string | null;
    apiKey?: string;
    folderId?: string;
    resourceKey?: string;
  }
): Promise<DriveApiFile[]> {
  const allFiles: DriveApiFile[] = [];
  let pageToken: string | undefined;
  let pageCount = 0;

  const headers: Record<string, string> = {};
  if (auth.accessToken) {
    headers.Authorization = `Bearer ${auth.accessToken}`;
  }
  if (auth.folderId && auth.resourceKey) {
    headers['X-Goog-Drive-Resource-Keys'] = `${auth.folderId}/${auth.resourceKey}`;
  }

  do {
    const params = new URLSearchParams({
      q: query,
      fields:
        'nextPageToken, files(id, name, mimeType, size, createdTime, modifiedTime, parents, webViewLink, webContentLink)',
      orderBy: 'createdTime desc',
      pageSize: '100',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }
    if (!auth.accessToken && auth.apiKey) {
      params.set('key', auth.apiKey);
    }

    const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
      headers,
    });

    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: { message?: string } };
        if (errJson.error?.message) {
          message = errJson.error.message;
        }
      } catch {
        // ignore parse error
      }

      if (
        res.status === 403 &&
        /sufficient permissions|permission|forbidden/i.test(message)
      ) {
        if (!auth.accessToken && auth.apiKey) {
          throw new Error(
            `Izin akses folder ditolak Google Drive (${message}). Dalam mode API Key, folder harus dibagikan sebagai "Siapa saja yang memiliki link (Pelihat)". Jika folder bersifat pribadi/terbatas, gunakan metode "Apps Script URL" atau "OAuth 2.0".`
          );
        }
        throw new Error(
          `Akun Google yang login tidak memiliki izin membaca folder ini (${message}).`
        );
      }

      throw new Error(`Google Drive API error: ${message}`);
    }

    const data = (await res.json()) as {
      nextPageToken?: string;
      files?: DriveApiFile[];
    };
    if (data.files) {
      allFiles.push(...data.files);
    }
    pageToken = data.nextPageToken;
    pageCount += 1;
  } while (pageToken && pageCount < 20);

  return allFiles;
}

export interface FetchDriveResult {
  recordings: RecordingItem[];
  quota: DriveStorageQuota | null;
  folderName?: string;
}

async function fetchPublicFolderViaLocalProxy(
  folderId: string,
  resourceKey: string,
  settings: DriveSettings
): Promise<FetchDriveResult> {
  const params = new URLSearchParams({
    folderId,
    includeSubfolders: settings.includeSubfolders ? '1' : '0',
  });
  if (resourceKey) {
    params.set('resourceKey', resourceKey);
  }

  const res = await fetch(`./drive-public.php?${params.toString()}`);
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Endpoint lokal drive-public.php tidak tersedia (jalankan di server Apache/Laragon/XAMPP atau gunakan metode OAuth 2.0 / Apps Script).'
    );
  }

  const payload = (await res.json()) as {
    folderName?: string | null;
    files?: (DriveApiFile & { streamUrl?: string })[];
    error?: string;
  };

  if (!res.ok || payload.error) {
    throw new Error(
      payload.error || `Gagal membaca folder publik Google Drive (HTTP ${res.status}).`
    );
  }

  const rawFiles = payload.files ?? [];
  const recordings = rawFiles
    .filter((f) => isAllowedAudioFile(f, settings.allowedExtensions))
    .map((f) => mapDriveFileToRecording(f, { streamUrl: f.streamUrl }))
    .sort(
      (a, b) =>
        new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime()
    );

  return {
    recordings,
    quota: null,
    folderName: payload.folderName || settings.folderName || undefined,
  };
}

async function collectSubfolderTree(
  rootFolderId: string,
  auth: {
    accessToken?: string | null;
    apiKey?: string;
    folderId?: string;
    resourceKey?: string;
  }
): Promise<{
  folderIds: string[];
  pathMap: Map<string, string[]>;
}> {
  const collected = [rootFolderId];
  const visited = new Set<string>([rootFolderId]);
  const pathMap = new Map<string, string[]>([[rootFolderId, []]]);
  let frontier = [rootFolderId];

  for (let depth = 0; depth < 5 && frontier.length > 0 && collected.length < 80; depth++) {
    const parentClause = frontier.map((id) => `'${id}' in parents`).join(' or ');
    const subFolders = await listDriveFilesWithQuery(
      `(${parentClause}) and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      auth
    );
    const nextFrontier: string[] = [];
    for (const sf of subFolders) {
      if (!visited.has(sf.id) && collected.length < 80) {
        visited.add(sf.id);
        collected.push(sf.id);
        const parentId = sf.parents?.find((p) => pathMap.has(p));
        const parentPath = parentId ? pathMap.get(parentId) ?? [] : [];
        pathMap.set(sf.id, [...parentPath, sf.name]);
        nextFrontier.push(sf.id);
      }
    }
    frontier = nextFrontier;
  }

  return { folderIds: collected, pathMap };
}

export async function fetchDriveRecordings(
  settings: DriveSettings,
  accessToken: string | null
): Promise<FetchDriveResult> {
  const folderId = extractFolderId(settings.folderInput || settings.folderId);

  if (settings.mode === 'apps_script') {
    const baseUrl = settings.appsScriptUrl.trim();
    if (!baseUrl) {
      throw new Error('URL Google Apps Script Web App belum diisi.');
    }
    const url = new URL(baseUrl);
    if (folderId) {
      url.searchParams.set('folderId', folderId);
    }

    const res = await fetch(url.toString());
    if (!res.ok) {
      throw new Error(`Gagal mengambil data dari Apps Script (HTTP ${res.status}).`);
    }
    type AppsScriptFile = DriveApiFile & {
      streamUrl?: string;
      durationSeconds?: number;
    };
    const payload = (await res.json()) as
      | AppsScriptFile[]
      | {
          files?: AppsScriptFile[];
          storageQuota?: DriveStorageQuota;
          folderName?: string;
          error?: string;
        };

    if (!Array.isArray(payload) && payload.error) {
      throw new Error(payload.error);
    }

    const rawFiles: AppsScriptFile[] = Array.isArray(payload)
      ? payload
      : payload.files ?? [];
    const recordings = rawFiles
      .filter((f) => isAllowedAudioFile(f, settings.allowedExtensions))
      .map((f) =>
        mapDriveFileToRecording(f, {
          streamUrl: f.streamUrl,
          durationSeconds: f.durationSeconds,
        })
      );

    return {
      recordings,
      quota: Array.isArray(payload) ? null : payload.storageQuota ?? null,
      folderName: Array.isArray(payload) ? undefined : payload.folderName,
    };
  }

  if (settings.mode === 'oauth' && !accessToken) {
    throw new Error(
      'Sesi Google OAuth belum aktif atau sudah berakhir. Silakan hubungkan ulang di menu Setting.'
    );
  }

  if (!folderId) {
    throw new Error(
      'Link atau ID Folder Google Drive wajib diisi. Aplikasi hanya menyinkronkan folder Drive yang ditentukan.'
    );
  }

  const resourceKey =
    extractResourceKey(settings.folderInput) || settings.resourceKey || '';

  // In Folder Publik (apikey) mode: if API Key is empty, use local public folder bridge directly
  if (settings.mode === 'apikey' && !settings.apiKey.trim()) {
    return fetchPublicFolderViaLocalProxy(folderId, resourceKey, settings);
  }

  const auth =
    settings.mode === 'oauth'
      ? { accessToken, folderId, resourceKey }
      : { apiKey: settings.apiKey.trim(), folderId, resourceKey };

  try {
    const tree = settings.includeSubfolders
      ? await collectSubfolderTree(folderId, auth)
      : { folderIds: [folderId], pathMap: new Map<string, string[]>([[folderId, []]]) };

    // Query in chunks of 15 parent IDs to stay well within Drive query limits
    const allRawFiles: DriveApiFile[] = [];
    for (let i = 0; i < tree.folderIds.length; i += 15) {
      const chunk = tree.folderIds.slice(i, i + 15);
      const parentClause = chunk.map((id) => `'${id}' in parents`).join(' or ');
      const filesChunk = await listDriveFilesWithQuery(
        `(${parentClause}) and trashed = false`,
        auth
      );
      allRawFiles.push(...filesChunk);
    }

    const [quota, resolvedFolderName] = await Promise.all([
      settings.mode === 'oauth' && accessToken
        ? fetchDriveAboutQuota(accessToken)
        : Promise.resolve(null),
      settings.folderName
        ? Promise.resolve(settings.folderName)
        : fetchFolderName(folderId, auth),
    ]);

    const recordings = allRawFiles
      .filter((f) => isAllowedAudioFile(f, settings.allowedExtensions))
      .map((f) => {
        const parentId = f.parents?.find((p) => tree.pathMap.has(p));
        const pathParts = parentId ? tree.pathMap.get(parentId) ?? [] : [];
        return mapDriveFileToRecording(f, { pathParts });
      })
      .sort(
        (a, b) =>
          new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime()
      );

    return {
      recordings,
      quota,
      folderName: resolvedFolderName,
    };
  } catch (err) {
    // If Google Drive API rejects API Key on an "Anyone with the link" folder (403),
    // automatically fall back to the local public folder reader (drive-public.php).
    if (
      settings.mode === 'apikey' &&
      err instanceof Error &&
      /izin|permissions|forbidden|403/i.test(err.message)
    ) {
      try {
        return await fetchPublicFolderViaLocalProxy(folderId, resourceKey, settings);
      } catch {
        throw err;
      }
    }
    throw err;
  }
}

export interface FetchMultiDriveResult {
  recordings: RecordingItem[];
  quota: DriveStorageQuota | null;
  folderNames: string[];
  folderNamesBySlot: { 1?: string; 2?: string };
}

export async function fetchDriveRecordingsForFolders(
  baseSettings: DriveSettings,
  folders: UserDriveFolderSlot[],
  accessToken: string | null
): Promise<FetchMultiDriveResult> {
  const assignedFolders = folders.filter((slot) => slot.folderId.trim() !== '');
  if (assignedFolders.length === 0) {
    return { recordings: [], quota: null, folderNames: [], folderNamesBySlot: {} };
  }

  const results = await Promise.all(
    assignedFolders.map((slot) =>
      fetchDriveRecordings(
        {
          ...baseSettings,
          folderInput: slot.folderInput,
          folderId: slot.folderId,
          folderName: slot.folderName,
          resourceKey: slot.resourceKey,
        },
        accessToken
      )
    )
  );

  const byKey = new Map<string, RecordingItem>();
  const resolvedNames: string[] = [];
  const folderNamesBySlot: { 1?: string; 2?: string } = {};
  let quota: DriveStorageQuota | null = null;
  const multiFolder = assignedFolders.length > 1;

  results.forEach((res, idx) => {
    const slotNumber = assignedFolders[idx].slotNumber;
    const resolvedName = res.folderName || assignedFolders[idx].folderName || '';
    const label = resolvedName || `Folder ${slotNumber}`;
    if (resolvedName) {
      resolvedNames.push(resolvedName);
      folderNamesBySlot[slotNumber] = resolvedName;
    }
    if (!quota && res.quota) {
      quota = res.quota;
    }
    for (const item of res.recordings) {
      const dedupeKey = `${slotNumber}:${item.id}`;
      if (byKey.has(dedupeKey)) continue;
      const prefixedPath =
        multiFolder && label
          ? item.folderPath
            ? `[${label}] ${item.folderPath}`
            : `[${label}]`
          : item.folderPath;
      byKey.set(dedupeKey, {
        ...item,
        folderPath: prefixedPath,
        folderSlot: slotNumber,
        sourceFolderName: label,
      });
    }
  });

  const merged = Array.from(byKey.values()).sort(
    (a, b) =>
      new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime()
  );

  return {
    recordings: merged,
    quota,
    folderNames: resolvedNames,
    folderNamesBySlot,
  };
}

export async function fetchRecordingAudioUrl(
  item: RecordingItem,
  settings: DriveSettings,
  accessToken: string | null
): Promise<{ url: string; revokeOnCleanup: boolean }> {
  if (item.streamUrl) {
    return { url: item.streamUrl, revokeOnCleanup: false };
  }

  if (settings.mode === 'oauth' && accessToken) {
    const res = await fetch(`${DRIVE_API_BASE}/files/${item.id}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      throw new Error(`Gagal memutar audio dari Google Drive (HTTP ${res.status}).`);
    }
    const blob = await res.blob();
    return { url: URL.createObjectURL(blob), revokeOnCleanup: true };
  }

  if (settings.mode === 'apikey' && settings.apiKey.trim()) {
    const url = `${DRIVE_API_BASE}/files/${item.id}?alt=media&key=${encodeURIComponent(settings.apiKey.trim())}`;
    return { url, revokeOnCleanup: false };
  }

  if (item.webContentLink) {
    return { url: item.webContentLink, revokeOnCleanup: false };
  }

  throw new Error('Tidak ada akses streaming untuk file rekaman ini.');
}
