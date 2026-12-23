import { useEffect, useState } from 'react';
import {
  AudioLines,
  BarChart3,
  Calendar,
  Clock,
  Cloud,
  CloudUpload,
  HardDrive,
  TriangleAlert,
  Mic,
  RefreshCw,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import type { DashboardStats, DriveConnectionMode } from '../types/recording';
import {
  formatDateMediumID,
  formatDayNameID,
  formatGb,
  formatMonthYearID,
  formatNumberID,
  formatTimeHMS,
} from '../utils/format';
import { DistributionDonutChart } from './DistributionDonutChart';
import { UploadIntensityChart } from './UploadIntensityChart';

interface DashboardPageProps {
  stats: DashboardStats;
  lastUpdatedAt: Date;
  isSyncing: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
  connectionMode: DriveConnectionMode;
  isConnected: boolean;
  isSuperAdmin: boolean;
  folderName?: string;
  syncError?: string | null;
}

export function DashboardPage({
  stats,
  lastUpdatedAt,
  isSyncing,
  onRefresh,
  onOpenSettings,
  connectionMode,
  isConnected,
  isSuperAdmin,
  folderName,
  syncError,
}: DashboardPageProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const kpiCards = [
    {
      title: 'Total Rekaman',
      value: formatNumberID(stats.totalRecordings),
      subtext: 'Semua waktu',
      growth: stats.growthTotalPct,
      icon: AudioLines,
      iconBg: 'bg-[#2563EB]',
      badgeClass: 'bg-blue-50 text-[#2563EB]',
    },
    {
      title: 'Rekaman Hari Ini',
      value: formatNumberID(stats.todayRecordings),
      subtext: formatDateMediumID(now),
      growth: stats.growthTodayPct,
      icon: Mic,
      iconBg: 'bg-[#22C55E]',
      badgeClass: 'bg-emerald-50 text-emerald-600',
    },
    {
      title: 'Rekaman Bulan Ini',
      value: formatNumberID(stats.monthRecordings),
      subtext: formatMonthYearID(now),
      growth: stats.growthMonthPct,
      icon: Calendar,
      iconBg: 'bg-[#7C3AED]',
      badgeClass: 'bg-purple-50 text-purple-600',
    },
    {
      title: 'Total Upload',
      value: formatGb(stats.totalUploadBytes),
      subtext: 'Semua waktu',
      growth: stats.growthUploadPct,
      icon: CloudUpload,
      iconBg: 'bg-[#F97316]',
      badgeClass: 'bg-orange-50 text-orange-600',
    },
  ];

  const statusColorClass =
    stats.systemStatus === 'Aman'
      ? 'text-emerald-600'
      : stats.systemStatus === 'Perhatian'
        ? 'text-amber-600'
        : 'text-rose-600';

  return (
    <div className="space-y-5">
      {stats.storageUsedPct >= 80 && (
        <div
          role="alert"
          className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${
            stats.storageUsedPct >= 90
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="text-sm font-bold">
              {stats.storageUsedPct >= 90
                ? 'Penyimpanan hampir penuh'
                : 'Penyimpanan mendekati penuh'}
            </p>
            <p className="mt-0.5 text-xs">
              Kapasitas akun sudah terpakai {stats.storageUsedPct.toFixed(1)}% (
              {formatGb(stats.storageUsedBytes, 1)} dari{' '}
              {formatGb(stats.storageTotalBytes, 0)}). Pertimbangkan menambah
              kapasitas atau mengelola file.
            </p>
          </div>
        </div>
      )}
      {/* Top Header + Live Clock */}
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <BarChart3 className="h-6 w-6 text-slate-800" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Dashboard
            </h1>

            {isSuperAdmin &&
              (isConnected ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                  <Cloud className="h-3.5 w-3.5" />
                  Google Drive ({connectionMode.toUpperCase()})
                  {folderName ? ` • ${folderName}` : ''}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 transition hover:bg-amber-100"
                >
                  <Settings className="h-3 w-3" />
                  Belum Terhubung • Hubungkan Google Drive
                </button>
              ))}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Ringkasan perekaman dan aktivitas sistem
          </p>
        </div>

        <div className="flex flex-col items-start gap-2 md:items-end">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>
              Terakhir diperbarui: {formatDateMediumID(lastUpdatedAt)}{' '}
              {formatTimeHMS(lastUpdatedAt)}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isSyncing}
              title="Muat ulang data"
              className="rounded-md p-1 text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex items-center gap-4 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 shadow-xs">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-5 w-5 text-slate-700" />
              <div className="leading-tight">
                <div className="text-sm font-bold text-slate-900">
                  {formatDateMediumID(now)}
                </div>
                <div className="text-xs text-slate-500">{formatDayNameID(now)}</div>
              </div>
            </div>

            <div className="h-8 w-px bg-slate-200" />

            <div className="flex items-center gap-2.5">
              <Clock className="h-5 w-5 text-slate-700" />
              <div className="leading-tight">
                <div className="text-sm font-bold tabular-nums text-slate-900">
                  {formatTimeHMS(now)}
                </div>
                <div className="text-xs text-slate-500">WIB</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sync error banner if any */}
      {syncError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{isSuperAdmin ? syncError : syncError.replaceAll(/Google Drive/gi, 'folder rekaman')}</span>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700"
            >
              Buka Setting
            </button>
          )}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const isPositive = card.growth >= 0;
          return (
            <div
              key={card.title}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:shadow-sm"
            >
              <div className="flex items-center gap-4">
                <div
                  className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-full text-white shadow-xs ${card.iconBg}`}
                >
                  <Icon className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-500">{card.title}</p>
                  <p className="mt-0.5 truncate text-2xl font-extrabold tracking-tight text-slate-900">
                    {card.value}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-slate-400">
                      {card.subtext}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${card.badgeClass}`}
                    >
                      {isPositive ? '↑' : '↓'} {Math.abs(card.growth).toFixed(1)}%
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Middle Row: 7-Day Upload Intensity + Distribution Donut */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <UploadIntensityChart
            data={stats.last7Days}
            total7DaysBytes={stats.last7DaysTotalBytes}
          />
        </div>
        <div className="lg:col-span-5">
          <DistributionDonutChart
            distribution={stats.distribution}
            totalCount={stats.totalRecordings}
          />
        </div>
      </div>

      {/* Bottom Row: Ringkasan Aktivitas Sistem */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <h2 className="mb-5 text-[15px] font-bold text-slate-900">
          Ringkasan Aktivitas Sistem
        </h2>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. Penyimpanan Digunakan */}
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <HardDrive className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-500">
                Penyimpanan Digunakan
              </p>
              <p className="mt-0.5 text-xl font-extrabold text-slate-900">
                {formatGb(stats.storageUsedBytes, 1)}
              </p>
              <p className="text-xs text-slate-400">
                Dari {formatGb(stats.storageTotalBytes, 0)}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-all duration-500"
                    style={{ width: `${Math.min(100, stats.storageUsedPct)}%` }}
                  />
                </div>
                <span className="text-[11px] font-semibold text-[#2563EB]">
                  {stats.storageUsedPct.toFixed(1)}%
                </span>
              </div>
            </div>
          </div>

          {/* 2. Total Upload */}
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CloudUpload className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Total Upload</p>
              <p className="mt-0.5 text-xl font-extrabold text-slate-900">
                {formatGb(stats.totalUploadBytes, 2)}
              </p>
              <p className="text-xs text-slate-400">Semua waktu</p>
            </div>
          </div>

          {/* 3. Status Sistem */}
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Status Sistem</p>
              <p className="mt-0.5 text-xl font-extrabold text-slate-900">
                {stats.systemStatus}
              </p>
              <p className={`text-xs font-medium ${statusColorClass}`}>
                {isSuperAdmin ? stats.systemStatusText : stats.systemStatusText.replaceAll('Google Drive', 'folder rekaman')}
              </p>
            </div>
          </div>

          {/* 4. Waktu Aktif Sistem */}
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-500">
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Waktu Aktif Sistem
              </p>
              <p className="mt-0.5 text-xl font-extrabold text-slate-900">
                {stats.uptimeDays} Hari
              </p>
              <p className="text-xs text-slate-400">{stats.uptimeSinceLabel}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
