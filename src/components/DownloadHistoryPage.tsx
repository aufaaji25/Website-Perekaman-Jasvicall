import { useEffect, useState } from 'react';
import { Download, ExternalLink, History, Loader2, Trash2 } from 'lucide-react';
import { formatDateMediumID } from '../utils/format';
import { deleteDownloadHistory, loadDownloadHistory, type DownloadHistoryEntry } from '../services/downloadHistory';

export function DownloadHistoryPage() {
  const [items, setItems] = useState<DownloadHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadDownloadHistory()
      .then((history) => { if (!cancelled) setItems(history); })
      .catch((err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Gagal memuat riwayat unduh.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const deleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Hapus ${selectedIds.length} catatan riwayat unduh yang dipilih? File di Google Drive tidak akan dihapus.`)) return;
    setDeleting(true);
    setError('');
    try {
      await deleteDownloadHistory(selectedIds);
      const removed = new Set(selectedIds);
      setItems((current) => current.filter((entry) => !removed.has(entry.id)));
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus riwayat unduh.');
    } finally {
      setDeleting(false);
    }
  };

  const allSelected = items.length > 0 && selectedIds.length === items.length;

  return (
    <section className="space-y-5">
      <div>
        <div className="flex items-center gap-2.5">
          <History className="h-6 w-6 text-slate-800" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Riwayat Unduh</h1>
        </div>
        <p className="mt-1 text-sm text-slate-500">Daftar file yang diunduh beserta akun dan waktu unduh.</p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        {error && <p role="alert" className="border-b border-rose-200 bg-rose-50 px-5 py-3 text-sm text-rose-800">{error}</p>}
        {items.length > 0 && <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600"><input type="checkbox" checked={allSelected} onChange={(event) => setSelectedIds(event.target.checked ? items.map((item) => item.id) : [])} className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]" /> Pilih semua</label>
          <button type="button" disabled={selectedIds.length === 0 || deleting} onClick={() => void deleteSelected()} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /> {deleting ? 'Menghapus…' : `Hapus dipilih${selectedIds.length ? ` (${selectedIds.length})` : ''}`}</button>
        </div>}
        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-14 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat riwayat...</div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center"><Download className="h-9 w-9 text-slate-300" /><p className="mt-3 text-sm font-semibold text-slate-700">Belum ada unduhan</p></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead><tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold tracking-wide text-slate-500 uppercase"><th className="w-10 px-4 py-3.5"></th><th className="px-5 py-3.5">File</th><th className="px-4 py-3.5">Nomor Tujuan</th><th className="px-4 py-3.5">Folder</th><th className="px-4 py-3.5">Diunduh oleh</th><th className="px-4 py-3.5">Waktu</th><th className="px-5 py-3.5 text-right">Link</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3.5"><input type="checkbox" aria-label={`Pilih ${item.fileName}`} checked={selectedIds.includes(item.id)} onChange={(event) => setSelectedIds((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]" /></td>
                  <td className="max-w-[360px] truncate px-5 py-3.5 font-semibold text-slate-800">{item.fileName}<span className="ml-2 text-xs font-normal text-slate-500">{item.format}</span></td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-600">{item.destinationNumber || '—'}</td>
                  <td className="px-4 py-3.5 text-xs text-slate-600">{item.folderName || '—'}</td>
                  <td className="px-4 py-3.5 text-xs text-slate-600">{item.downloadedBy}</td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-600">{formatDateMediumID(new Date(item.downloadedAt))}</td>
                  <td className="px-5 py-3.5 text-right"><a href={`https://drive.google.com/open?id=${encodeURIComponent(item.fileId)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><ExternalLink className="h-3.5 w-3.5" /> Drive</a></td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
