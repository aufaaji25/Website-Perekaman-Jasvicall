import { useState } from 'react';
import { ArchiveRestore, FileAudio, Trash2 } from 'lucide-react';
import type { RecordingTrashItem } from '../types/recording';
import { formatDateMediumID, formatDuration, formatFileSize } from '../utils/format';

interface TrashPageProps {
  items: RecordingTrashItem[];
  onRestore: (keys: string[]) => Promise<void>;
  onPurge: (keys: string[]) => Promise<void>;
  canPurge: boolean;
}

export function TrashPage({ items, onRestore, onPurge, canPurge }: TrashPageProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const restore = async (item: RecordingTrashItem) => {
    setBusyKey(item.trashKey);
    setActionError(null);
    try {
      await onRestore([item.trashKey]);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Gagal memulihkan keterangan.');
    } finally {
      setBusyKey(null);
    }
  };

  const purge = async (item: RecordingTrashItem) => {
    if (!window.confirm('Hapus keterangan ini secara permanen? File audio di Google Drive tidak akan dihapus.')) return;
    setBusyKey(item.trashKey);
    setActionError(null);
    try {
      await onPurge([item.trashKey]);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Gagal menghapus keterangan.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2.5">
          <Trash2 className="h-6 w-6 text-slate-800" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sampah Rekaman</h1>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        {actionError && (
          <p role="alert" className="border-b border-rose-200 bg-rose-50 px-5 py-3 text-sm text-rose-800">
            {actionError}
          </p>
        )}
        {items.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <Trash2 className="h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">Sampah kosong</p>
            <p className="mt-1 text-xs text-slate-500">Keterangan rekaman yang dipindahkan ke sampah akan muncul di sini.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="px-5 py-3.5">Keterangan Rekaman</th>
                  <th className="px-4 py-3.5">Dihapus oleh</th>
                  <th className="px-4 py-3.5">Waktu dihapus</th>
                  <th className="px-5 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const recording = item.metadata;
                  if (!recording) return null;
                  const deletedAt = new Date(item.deletedAt);
                  return (
                    <tr key={item.trashKey} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="flex items-start gap-3">
                          <FileAudio className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                          <div className="min-w-0">
                            <p className="max-w-[420px] truncate font-semibold text-slate-800">{recording.name}</p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {recording.destinationNumber || 'Tanpa nomor tujuan'} · {recording.formatGroup} · {formatFileSize(recording.sizeBytes)} · {formatDuration(recording.durationSeconds)}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {recording.sourceFolderName || `Folder ${recording.folderSlot ?? 1}`} · {formatDateMediumID(new Date(recording.createdTime))}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">{item.deletedByName || item.ownerName}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-600">
                        {Number.isNaN(deletedAt.getTime()) ? '-' : formatDateMediumID(deletedAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyKey === item.trashKey}
                            onClick={() => void restore(item)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 px-2.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                          >
                            <ArchiveRestore className="h-3.5 w-3.5" /> Pulihkan
                          </button>
                          {canPurge && <button
                            type="button"
                            disabled={busyKey === item.trashKey}
                            onClick={() => void purge(item)}
                            title="Hapus keterangan permanen; file Drive tetap utuh"
                            className="rounded-lg border border-rose-200 p-2 text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
