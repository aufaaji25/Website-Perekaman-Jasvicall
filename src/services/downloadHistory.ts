import type { RecordingItem } from '../types/recording';

const STORAGE_KEY = 'jasvicall_download_history_v1';

export interface DownloadHistoryEntry {
  id: number;
  fileId: string;
  fileName: string;
  destinationNumber: string;
  folderName: string;
  format: string;
  downloadedBy: string;
  downloadedAt: string;
}

function loadLocalHistory(): DownloadHistoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) as DownloadHistoryEntry[] : [];
  } catch {
    return [];
  }
}

function saveLocalHistory(entries: DownloadHistoryEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, 1000)));
  } catch {
    // Local history is a best-effort fallback when server-side PHP is unavailable.
  }
}

export async function recordDownload(item: RecordingItem, userName: string, userId: string): Promise<void> {
  const entry: DownloadHistoryEntry = {
    id: Date.now(),
    fileId: item.id,
    fileName: item.name,
    destinationNumber: item.destinationNumber || '',
    folderName: item.sourceFolderName || '',
    format: item.formatGroup,
    downloadedBy: userName,
    downloadedAt: new Date().toISOString(),
  };
  saveLocalHistory([entry, ...loadLocalHistory()]);

  try {
    const response = await fetch('./download-history-api.php?action=record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ fileId: item.id, fileName: item.name, destinationNumber: entry.destinationNumber, folderName: entry.folderName, format: item.formatGroup, userId }),
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return;
  } catch {
    // The local entry is retained for static/Vite development servers.
  }
}

export async function loadDownloadHistory(): Promise<DownloadHistoryEntry[]> {
  try {
    const response = await fetch('./download-history-api.php?action=list', {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
      const payload = await response.json() as { items?: DownloadHistoryEntry[] };
      if (Array.isArray(payload.items)) return payload.items;
    }
  } catch {
    // Fall through to the browser's local history.
  }
  return loadLocalHistory();
}

export async function deleteDownloadHistory(ids: number[]): Promise<void> {
  const idSet = new Set(ids);
  const removeLocal = () => saveLocalHistory(loadLocalHistory().filter((entry) => !idSet.has(entry.id)));
  try {
    const response = await fetch('./download-history-api.php?action=delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ ids }),
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      removeLocal();
      return;
    }
    const payload = await response.json() as { error?: string };
    if (!response.ok) throw new Error(payload.error || 'Gagal menghapus riwayat unduh.');
    removeLocal();
  } catch (error) {
    if (error instanceof Error && error.message !== 'Failed to fetch') throw error;
    removeLocal();
  }
}
