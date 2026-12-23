import type { RecordingItem, RecordingTrashItem } from '../types/recording.ts';

const LOCAL_TRASH_KEY = 'jasvicall_recording_trash_v1';
const API_URL = './recordings-api.php';

class RecordingTrashApiUnavailableError extends Error {}

export interface RecordingTrashState {
  items: RecordingTrashItem[];
  hiddenKeys: string[];
}

export function makeRecordingTrashKey(folderId: string, recordingId: string) {
  return `${folderId}::${recordingId}`;
}

export function loadCachedRecordingTrash(): RecordingTrashState {
  return stateFromItems(readLocalTrash());
}

function readLocalTrash(): RecordingTrashItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_TRASH_KEY) || '[]');
    return Array.isArray(parsed) ? (parsed as RecordingTrashItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalTrash(items: RecordingTrashItem[]) {
  localStorage.setItem(LOCAL_TRASH_KEY, JSON.stringify(items));
}

function cacheTrashState(state: RecordingTrashState) {
  const byKey = new Map(state.items.map((item) => [item.trashKey, item]));
  const existing = readLocalTrash();
  for (const item of existing) {
    if (state.hiddenKeys.includes(item.trashKey) && !byKey.has(item.trashKey)) {
      byKey.set(item.trashKey, { ...item, metadata: undefined, isPurged: true });
    }
  }
  for (const key of state.hiddenKeys) {
    if (!byKey.has(key)) {
      const [folderId = '', recordingId = ''] = key.split('::');
      byKey.set(key, {
        trashKey: key,
        recordingId,
        folderId,
        ownerUserId: '',
        ownerName: '',
        deletedByUserId: '',
        deletedByName: '',
        deletedAt: '',
        isPurged: true,
      });
    }
  }
  writeLocalTrash([...byKey.values()]);
}

function stateFromItems(items: RecordingTrashItem[]): RecordingTrashState {
  return {
    items: items.filter((item) => !item.isPurged && item.metadata),
    hiddenKeys: items.map((item) => item.trashKey),
  };
}

async function callApi<T>(action: string, payload?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}?action=${encodeURIComponent(action)}`, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: payload === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
  } catch {
    throw new RecordingTrashApiUnavailableError('Endpoint Sampah tidak terjangkau.');
  }
  if (!(response.headers.get('content-type') || '').includes('application/json')) {
    throw new RecordingTrashApiUnavailableError('Endpoint Sampah tidak tersedia.');
  }
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok || data.error) {
    throw new Error(data.error || `Gagal memproses Sampah (HTTP ${response.status}).`);
  }
  return data;
}

export async function loadRecordingTrash(): Promise<RecordingTrashState> {
  try {
    const result = await callApi<RecordingTrashState>('list');
    cacheTrashState(result);
    return result;
  } catch (error) {
    if (error instanceof RecordingTrashApiUnavailableError) {
      return stateFromItems(readLocalTrash());
    }
    throw error;
  }
}

export async function moveRecordingsToTrash(
  recordings: Array<{
    item: RecordingItem;
    folderId: string;
    ownerUserId: string;
    ownerName: string;
    deletedByUserId: string;
    deletedByName: string;
  }>
): Promise<RecordingTrashState> {
  const payloadItems: RecordingTrashItem[] = recordings.map((entry) => ({
    trashKey: makeRecordingTrashKey(entry.folderId, entry.item.id),
    recordingId: entry.item.id,
    folderId: entry.folderId,
    metadata: entry.item,
    ownerUserId: entry.ownerUserId,
    ownerName: entry.ownerName,
    deletedByUserId: entry.deletedByUserId,
    deletedByName: entry.deletedByName,
    deletedAt: new Date().toISOString(),
    isPurged: false,
  }));
  try {
    const result = await callApi<RecordingTrashState>('trash', { items: payloadItems });
    cacheTrashState(result);
    return result;
  } catch (error) {
    if (!(error instanceof RecordingTrashApiUnavailableError)) {
      throw error;
    }
    const current = readLocalTrash();
    const byKey = new Map(current.map((item) => [item.trashKey, item]));
    for (const item of payloadItems) byKey.set(item.trashKey, item);
    const next = [...byKey.values()];
    writeLocalTrash(next);
    return stateFromItems(next);
  }
}

export async function restoreTrashItems(keys: string[]): Promise<RecordingTrashState> {
  try {
    const result = await callApi<RecordingTrashState>('restore', { keys });
    cacheTrashState(result);
    return result;
  } catch (error) {
    if (!(error instanceof RecordingTrashApiUnavailableError)) throw error;
    const next = readLocalTrash().filter((item) => !keys.includes(item.trashKey));
    writeLocalTrash(next);
    return stateFromItems(next);
  }
}

export async function purgeTrashItems(keys: string[]): Promise<RecordingTrashState> {
  try {
    const result = await callApi<RecordingTrashState>('purge', { keys });
    cacheTrashState(result);
    return result;
  } catch (error) {
    if (!(error instanceof RecordingTrashApiUnavailableError)) throw error;
    const next = readLocalTrash().map((item) =>
      keys.includes(item.trashKey)
        ? { ...item, metadata: undefined, isPurged: true }
        : item
    );
    writeLocalTrash(next);
    return stateFromItems(next);
  }
}

