import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Calendar,
  Cloud,
  Download,
  FileAudio,
  Film,
  Folder,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Phone,
  Play,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { fetchRecordingAudioUrl } from '../services/googleDrive';
import type {
  AudioFormatGroup,
  DriveSettings,
  RecordingItem,
} from '../types/recording';
import type { UserDriveFolderSlot } from '../types/user';
import {
  formatDateMediumID,
  formatDuration,
  formatFileSize,
  formatNumberID,
  formatTimeHMS,
} from '../utils/format';

interface RecordingPageProps {
  recordings: RecordingItem[];
  settings: DriveSettings;
  accessToken: string | null;
  isConnected: boolean;
  isSuperAdmin: boolean;
  isSyncing: boolean;
  folderName?: string;
  driveFolders?: UserDriveFolderSlot[];
  onRefresh: () => void;
  onOpenSettings: () => void;
  onTrashRecordings: (items: RecordingItem[]) => Promise<void> | void;
  onDownloaded: (item: RecordingItem) => Promise<void> | void;
}

const FORMAT_STYLES: Record<
  AudioFormatGroup,
  { badge: string; dot: string }
> = {
  MP4: {
    badge: 'bg-purple-50 text-purple-700 border-purple-200',
    dot: 'bg-[#8B5CF6]',
  },
  GSM: {
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },
  Lainnya: {
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    dot: 'bg-[#F59E0B]',
  },
};

const PAGE_SIZE = 12;

export function RecordingPage({
  recordings,
  settings,
  accessToken,
  isConnected,
  isSuperAdmin,
  isSyncing,
  folderName,
  driveFolders = [],
  onRefresh,
  onOpenSettings,
  onTrashRecordings,
  onDownloaded,
}: RecordingPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFormat, setSelectedFormat] = useState<'Semua' | AudioFormatGroup>(
    'Semua'
  );
  const [selectedFolder, setSelectedFolder] = useState<'Semua' | 1 | 2>('Semua');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [isMovingToTrash, setIsMovingToTrash] = useState(false);
  const [trashError, setTrashError] = useState<string | null>(null);

  const getSelectionKey = (item: RecordingItem) =>
    `${item.folderSlot ?? 1}:${item.id}`;

  // Media player state (supports MP4 video+audio and audio formats)
  const [activeTrack, setActiveTrack] = useState<RecordingItem | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [revokeUrlRef, setRevokeUrlRef] = useState(false);
  const [isLoadingMedia, setIsLoadingMedia] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [hasVideoFrames, setHasVideoFrames] = useState(false);
  const [showVideoPreview, setShowVideoPreview] = useState(true);
  const mediaRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    return () => {
      if (revokeUrlRef && mediaUrl) {
        URL.revokeObjectURL(mediaUrl);
      }
    };
  }, [mediaUrl, revokeUrlRef]);

  const filteredRecordings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recordings.filter((item) => {
      if (selectedFolder !== 'Semua' && item.folderSlot !== selectedFolder) {
        return false;
      }
      if (selectedFormat !== 'Semua' && item.formatGroup !== selectedFormat) {
        return false;
      }
      if (dateFilter) {
        const itemDate = item.folderDate || item.createdTime.slice(0, 10);
        if (itemDate !== dateFilter && item.createdTime.slice(0, 10) !== dateFilter) {
          return false;
        }
      }
      if (q) {
        const hay = `${item.name} ${item.destinationNumber ?? ''} ${item.folderPath ?? ''} ${item.folderDate ?? ''} ${item.sourceFolderName ?? ''} ${item.formatGroup}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recordings, searchQuery, selectedFolder, selectedFormat, dateFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRecordings.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRecordings = filteredRecordings.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );
  const selectedRecordings = recordings.filter((item) =>
    selectedKeys.has(getSelectionKey(item))
  );

  const handleTrashSelected = async () => {
    if (selectedRecordings.length === 0) return;
    setIsMovingToTrash(true);
    setTrashError(null);
    try {
      await onTrashRecordings(selectedRecordings);
      setSelectedKeys(new Set());
    } catch (error) {
      setTrashError(error instanceof Error ? error.message : 'Gagal menghapus keterangan rekaman.');
    } finally {
      setIsMovingToTrash(false);
    }
  };

  const handlePlayToggle = async (item: RecordingItem) => {
    setMediaError(null);

    if (activeTrack?.id === item.id && mediaRef.current) {
      if (isPlaying) {
        mediaRef.current.pause();
        setIsPlaying(false);
      } else {
        try {
          await mediaRef.current.play();
          setIsPlaying(true);
        } catch {
          setMediaError('Gagal memutar rekaman.');
        }
      }
      return;
    }

    if (revokeUrlRef && mediaUrl) {
      URL.revokeObjectURL(mediaUrl);
    }

    const isMp4OrVideo =
      item.formatGroup === 'MP4' || item.mimeType.toLowerCase().startsWith('video/');

    setActiveTrack(item);
    setMediaUrl(null);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setHasVideoFrames(isMp4OrVideo);
    setShowVideoPreview(isMp4OrVideo);
    setIsLoadingMedia(true);

    try {
      const result = await fetchRecordingAudioUrl(item, settings, accessToken);
      setMediaUrl(result.url);
      setRevokeUrlRef(result.revokeOnCleanup);
    } catch (err) {
      setMediaError(
        err instanceof Error ? (isSuperAdmin ? err.message : err.message.replaceAll(/Google Drive/gi, 'folder rekaman')) : 'Gagal memuat file rekaman.'
      );
    } finally {
      setIsLoadingMedia(false);
    }
  };

  useEffect(() => {
    if (mediaUrl && mediaRef.current) {
      mediaRef.current.load();
      mediaRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [mediaUrl]);

  const handleDownload = async (item: RecordingItem) => {
    try {
      const res = await fetchRecordingAudioUrl(item, settings, accessToken);
      const url = res.url;
      const shouldRevoke = res.revokeOnCleanup;

      const a = document.createElement('a');
      a.href = url;
      a.download = item.name;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      await onDownloaded(item);

      if (shouldRevoke) {
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch (err) {
      setMediaError(
        err instanceof Error ? (isSuperAdmin ? err.message : err.message.replaceAll(/Google Drive/gi, 'folder rekaman')) : 'Gagal mengunduh file rekaman.'
      );
    }
  };

  const handleClosePlayer = () => {
    if (mediaRef.current) {
      mediaRef.current.pause();
    }
    if (revokeUrlRef && mediaUrl) {
      URL.revokeObjectURL(mediaUrl);
    }
    setActiveTrack(null);
    setMediaUrl(null);
    setIsPlaying(false);
    setHasVideoFrames(false);
    setMediaError(null);
  };

  const handleFullscreen = () => {
    if (mediaRef.current?.requestFullscreen) {
      void mediaRef.current.requestFullscreen().catch(() => { });
    }
  };

  const folderCounts = useMemo(() => {
    const map: Record<1 | 2, number> = { 1: 0, 2: 0 };
    for (const r of recordings) {
      if (r.folderSlot === 1 || r.folderSlot === 2) {
        map[r.folderSlot] += 1;
      }
    }
    return map;
  }, [recordings]);

  // Keep folder filters visible so files remain clearly separated even
  // when one folder is empty or has not been configured yet.
  const folderOptions: (1 | 2)[] = [1, 2];

  const folderLabel = (slot: 1 | 2) => {
    const folder = driveFolders.find((f) => f.slotNumber === slot);
    return folder?.folderName?.trim() || `Folder ${slot}`;
  };

  const folderScopedRecordings = useMemo(
    () =>
      selectedFolder === 'Semua'
        ? recordings
        : recordings.filter((r) => r.folderSlot === selectedFolder),
    [recordings, selectedFolder]
  );

  const formatCounts = useMemo(() => {
    const map: Record<'Semua' | AudioFormatGroup, number> = {
      Semua: folderScopedRecordings.length,
      MP4: 0,
      GSM: 0,
      Lainnya: 0,
    };
    for (const r of folderScopedRecordings) {
      map[r.formatGroup] += 1;
    }
    return map;
  }, [folderScopedRecordings]);

  const formatDateDisplay = (item: RecordingItem) => {
    const dt = new Date(item.createdTime);
    if (!Number.isNaN(dt.getTime())) {
      return {
        dateText: formatDateMediumID(dt),
        timeText: `${formatTimeHMS(dt)} WIB`,
      };
    }
    if (item.folderDate) {
      const fdt = new Date(`${item.folderDate}T00:00:00+07:00`);
      if (!Number.isNaN(fdt.getTime())) {
        return {
          dateText: formatDateMediumID(fdt),
          timeText: '-',
        };
      }
    }
    return { dateText: '-', timeText: '-' };
  };

  return (
    <div className="space-y-5 pb-28">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <AudioLines className="h-6 w-6 text-slate-800" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Daftar Rekaman
            </h1>
            {isSuperAdmin &&
              (isConnected ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                  <Cloud className="h-3.5 w-3.5" />
                  Folder Drive{folderName ? `: ${folderName}` : ' Terhubung'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                  Folder Drive Belum Terhubung
                </span>
              ))}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Putar rekaman MP4/audio, lihat tanggal, nomor tujuan, dan unduh file
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {isSuperAdmin && !isConnected && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <Settings className="h-4 w-4 text-slate-500" />
              Hubungkan Folder Drive
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isSyncing}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Folder'}</span>
          </button>
        </div>
      </div>

      {/* Filters Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Folder + Format pills */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            {folderOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                  Folder
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFolder('Semua');
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${selectedFolder === 'Semua'
                    ? 'bg-[#081C3E] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                    }`}
                >
                  <span>Semua</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${selectedFolder === 'Semua'
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-slate-500'
                      }`}
                  >
                    {formatNumberID(recordings.length)}
                  </span>
                </button>
                {folderOptions.map((slot) => {
                  const active = selectedFolder === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      title={folderLabel(slot)}
                      onClick={() => {
                        setSelectedFolder(slot);
                        setPage(1);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${active
                        ? 'bg-[#081C3E] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                        }`}
                    >
                      <Folder className="h-3.5 w-3.5" />
                      <span>{(['Root', 'Nonroot'] as const)[slot - 1]}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${active
                          ? 'bg-white/20 text-white'
                          : 'bg-white text-slate-500'
                          }`}
                      >
                        {formatNumberID(folderCounts[slot])}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {folderOptions.length > 0 && (
              <span className="hidden h-6 w-px bg-slate-200 sm:block" />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                Format
              </span>
              {(['Semua', 'MP4', 'GSM', 'Lainnya'] as const).map(
                (fmt) => {
                  const active = selectedFormat === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => {
                        setSelectedFormat(fmt);
                        setPage(1);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${active
                        ? 'bg-[#081C3E] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                        }`}
                    >
                      <span>{fmt}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${active
                          ? 'bg-white/20 text-white'
                          : 'bg-white text-slate-500'
                          }`}
                      >
                        {formatNumberID(formatCounts[fmt])}
                      </span>
                    </button>
                  );
                }
              )}
            </div>
          </div>

          {/* Search + Date */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:w-68">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama file atau nomor tujuan..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none"
              />
            </div>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter tanggal rekaman"
              className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-700 focus:border-[#2563EB] focus:bg-white focus:outline-none"
            />
            {(searchQuery ||
              dateFilter ||
              selectedFormat !== 'Semua' ||
              selectedFolder !== 'Semua') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setDateFilter('');
                    setSelectedFormat('Semua');
                    setSelectedFolder('Semua');
                    setPage(1);
                  }}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Reset
                </button>
              )}
          </div>
        </div>
      </div>

      {selectedRecordings.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm font-medium text-amber-900">
            {selectedRecordings.length} Rekaman Dipilih.
          </p>
          <button
            type="button"
            disabled={isMovingToTrash}
            onClick={() => void handleTrashSelected()}
            className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
            {isMovingToTrash ? 'Memindahkan...' : 'Hapus'}
          </button>
        </div>
      )}
      {trashError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {trashError}
        </p>
      )}

      {/* Table Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-4 py-3.5 text-center">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua rekaman di halaman ini"
                    checked={pagedRecordings.length > 0 && pagedRecordings.every((item) => selectedKeys.has(getSelectionKey(item)))}
                    onChange={(event) => {
                      setSelectedKeys((current) => {
                        const next = new Set(current);
                        for (const item of pagedRecordings) {
                          if (event.target.checked) next.add(getSelectionKey(item));
                          else next.delete(getSelectionKey(item));
                        }
                        return next;
                      });
                    }}
                    className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]"
                  />
                </th>
                <th className="px-5 py-3.5">Nama File</th>
                <th className="px-4 py-3.5">Nomor Tujuan</th>
                <th className="px-4 py-3.5">Format</th>
                <th className="px-4 py-3.5">Folder</th>
                <th className="px-4 py-3.5">Tanggal & Waktu</th>
                <th className="px-4 py-3.5">Durasi</th>
                <th className="px-4 py-3.5">Ukuran</th>
                <th className="px-5 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedRecordings.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-14 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <FileAudio className="h-10 w-10 text-slate-300" />
                      <p className="mt-3 text-sm font-semibold text-slate-700">
                        {recordings.length === 0 && !isConnected
                          ? 'Belum ada data rekaman'
                          : 'Tidak ada file rekaman ditemukan'}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {recordings.length === 0 && !isConnected
                          ? isSuperAdmin ? 'Pilih folder Google Drive di halaman Setting untuk menyinkronkan file rekaman.' : 'Pilih folder rekaman di halaman Setting untuk menyinkronkan file.'
                          : recordings.length === 0 && isConnected
                            ? isSuperAdmin ? 'Folder Google Drive yang dipilih belum memiliki file audio/MP4 yang sesuai filter ekstensi.' : 'Folder yang dipilih belum memiliki file audio/MP4 yang sesuai filter ekstensi.'
                            : 'Coba ubah kata kunci pencarian atau filter format.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                pagedRecordings.map((item) => {
                  const style = FORMAT_STYLES[item.formatGroup];
                  const isCurrent = activeTrack?.id === item.id;
                  const { dateText, timeText } = formatDateDisplay(item);

                  return (
                    <tr
                      key={`${item.folderSlot ?? 1}-${item.id}`}
                      className={`transition hover:bg-slate-50/80 ${isCurrent ? 'bg-blue-50/40' : ''
                        }`}
                    >
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${item.name}`}
                          checked={selectedKeys.has(getSelectionKey(item))}
                          onChange={(event) => {
                            const key = getSelectionKey(item);
                            setSelectedKeys((current) => {
                              const next = new Set(current);
                              if (event.target.checked) next.add(key);
                              else next.delete(key);
                              return next;
                            });
                          }}
                          className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]"
                        />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handlePlayToggle(item)}
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${isCurrent && isPlaying
                              ? 'bg-[#2563EB] text-white shadow-xs'
                              : 'bg-blue-50 text-[#2563EB] hover:bg-[#2563EB] hover:text-white'
                              }`}
                            title={isCurrent && isPlaying ? 'Jeda' : 'Putar rekaman'}
                          >
                            {isCurrent && isLoadingMedia ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : isCurrent && isPlaying ? (
                              <Pause className="h-4 w-4" />
                            ) : (
                              <Play className="ml-0.5 h-4 w-4" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <p className="max-w-[260px] truncate font-semibold text-slate-900 sm:max-w-[340px]">
                              {item.name}
                            </p>
                            <p className="max-w-[260px] truncate text-xs text-slate-400 sm:max-w-[340px]">
                              {item.folderPath || item.mimeType}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {item.destinationNumber ? (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-semibold text-slate-800">
                            <Phone className="h-3 w-3 text-[#2563EB]" />
                            {item.destinationNumber}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                          {item.formatGroup}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {item.folderSlot ? (
                          <span
                            title={
                              item.sourceFolderName || `Folder ${item.folderSlot}`
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800"
                          >
                            <Folder className="h-3 w-3 text-amber-500" />
                            Folder {item.folderSlot}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          <span>{dateText}</span>
                        </div>
                        <div className="pl-5 text-[11px] text-slate-500">
                          {timeText}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap font-medium tabular-nums text-slate-700">
                        {formatDuration(
                          isCurrent && duration > 0
                            ? duration
                            : item.durationSeconds
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap tabular-nums text-slate-600">
                        {formatFileSize(item.sizeBytes)}
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDownload(item)}
                            title="Unduh rekaman"
                            className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Download className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filteredRecordings.length > PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/50 px-5 py-3 text-xs text-slate-600">
            <span>
              Menampilkan {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredRecordings.length)} dari{' '}
              {formatNumberID(filteredRecordings.length)} rekaman
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <span className="font-semibold text-slate-800">
                Hal {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Bottom Media Player (MP4 Video + Audio) */}
      {activeTrack && (
        <div className="fixed right-4 bottom-4 left-4 z-40 mx-auto max-w-4xl overflow-hidden rounded-2xl border border-slate-700/60 bg-[#081C3E] text-white shadow-2xl">
          {/* Video Preview Panel (shown for MP4/video files when toggled on) */}
          <div
            className={
              hasVideoFrames && showVideoPreview
                ? 'relative border-b border-white/10 bg-black'
                : 'hidden'
            }
          >
            <video
              ref={mediaRef}
              src={mediaUrl ?? undefined}
              playsInline
              muted={isMuted}
              preload="metadata"
              onClick={() => void handlePlayToggle(activeTrack)}
              onTimeUpdate={() =>
                setCurrentTime(mediaRef.current?.currentTime ?? 0)
              }
              onLoadedMetadata={() => {
                const el = mediaRef.current;
                if (!el) return;
                setDuration(el.duration || 0);
                // Keep video preview visible only if stream actually contains video dimensions
                if (el.videoWidth === 0 && el.videoHeight === 0) {
                  setHasVideoFrames(false);
                } else {
                  setHasVideoFrames(true);
                }
              }}
              onEnded={() => setIsPlaying(false)}
              onError={() => {
                setIsPlaying(false);
                setMediaError(
                  'Format media tidak didukung atau akses file ditolak.'
                );
              }}
              className="mx-auto max-h-64 w-full cursor-pointer object-contain"
            />
            <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleFullscreen}
                title="Layar penuh"
                className="rounded-lg bg-slate-900/75 p-1.5 text-white backdrop-blur-xs transition hover:bg-slate-900"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowVideoPreview(false)}
                title="Perkecil tampilan video"
                className="rounded-lg bg-slate-900/75 p-1.5 text-white backdrop-blur-xs transition hover:bg-slate-900"
              >
                <Minimize2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Control Bar */}
          <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => handlePlayToggle(activeTrack)}
                disabled={isLoadingMedia}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white transition hover:bg-blue-500"
              >
                {isLoadingMedia ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-5 w-5" />
                ) : (
                  <Play className="ml-0.5 h-5 w-5" />
                )}
              </button>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  {activeTrack.name}
                </p>
                <p className="truncate text-xs text-slate-300">
                  {activeTrack.destinationNumber
                    ? `Tujuan: ${activeTrack.destinationNumber} • `
                    : ''}
                  {formatDateDisplay(activeTrack).dateText} •{' '}
                  {activeTrack.formatGroup} ({formatFileSize(activeTrack.sizeBytes)})
                  {mediaError && (
                    <span className="ml-2 text-rose-300">• {mediaError}</span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-1 items-center gap-2.5 sm:max-w-md">
              {hasVideoFrames && (
                <button
                  type="button"
                  onClick={() => setShowVideoPreview((v) => !v)}
                  title={showVideoPreview ? 'Sembunyikan video' : 'Tampilkan video'}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${showVideoPreview
                    ? 'bg-purple-500/30 text-purple-200'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                >
                  <Film className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Video</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                title={isMuted ? 'Bunyikan suara' : 'Bisukan suara'}
                className="rounded-lg p-1 text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                {isMuted ? (
                  <VolumeX className="h-4 w-4 text-rose-300" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>

              <span className="w-11 text-right text-xs tabular-nums text-slate-300">
                {formatDuration(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration || 100}
                value={Math.min(currentTime, duration || 100)}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  if (mediaRef.current) {
                    mediaRef.current.currentTime = t;
                  }
                  setCurrentTime(t);
                }}
                className="h-1.5 flex-1 cursor-pointer accent-[#3B82F6]"
                aria-label="Posisi pemutaran media"
              />
              <span className="w-11 text-xs tabular-nums text-slate-300">
                {formatDuration(duration || activeTrack.durationSeconds)}
              </span>
              <button
                type="button"
                onClick={handleClosePlayer}
                title="Tutup pemutar"
                className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
