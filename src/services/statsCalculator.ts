import type {
  AudioFormatGroup,
  DashboardStats,
  DriveStorageQuota,
  FormatDistributionItem,
  RecordingItem,
} from '../types/recording';
import { formatDateShortID, toLocalDateKey } from '../utils/format.ts';

const FORMAT_COLORS: Record<AudioFormatGroup, string> = {
  MP4: '#8B5CF6',
  GSM: '#9CA3AF',
  Lainnya: '#F59E0B',
};

function computeGrowthPct(current: number, previous: number): number {
  if (previous <= 0) return current > 0 ? 100 : 0;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

export function calculateDashboardStats(
  recordings: RecordingItem[],
  options: {
    storageLimitGb: number;
    useDriveQuota: boolean;
    driveQuota?: DriveStorageQuota | null;
    isConnected: boolean;
    connectionError?: string | null;
    sessionStartedAt?: Date;
    now?: Date;
  }
): DashboardStats {
  const now = options.now ?? new Date();
  const todayKey = toLocalDateKey(now);

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const prevMonthDate = new Date(currentYear, currentMonth - 1, 1);
  const prevMonthYear = prevMonthDate.getFullYear();
  const prevMonth = prevMonthDate.getMonth();

  const dayBuckets = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - idx));
    return {
      dateKey: toLocalDateKey(d),
      label: formatDateShortID(d),
      bytes: 0,
      gb: 0,
      count: 0,
      isToday: idx === 6,
    };
  });
  const bucketMap = new Map(dayBuckets.map((b) => [b.dateKey, b]));

  let todayRecordings = 0;
  let yesterdayRecordings = 0;
  let monthRecordings = 0;
  let prevMonthRecordings = 0;
  let totalUploadBytes = 0;
  let prev7DaysBytes = 0;

  const prev7CutoffStart = new Date(now);
  prev7CutoffStart.setDate(prev7CutoffStart.getDate() - 13);
  prev7CutoffStart.setHours(0, 0, 0, 0);

  const last7CutoffStart = new Date(now);
  last7CutoffStart.setDate(last7CutoffStart.getDate() - 6);
  last7CutoffStart.setHours(0, 0, 0, 0);

  const countsByFormat: Record<AudioFormatGroup, number> = {
    MP4: 0,
    GSM: 0,
    Lainnya: 0,
  };

  let earliestDate: Date | null = null;

  for (const item of recordings) {
    const size = Number.isFinite(item.sizeBytes) ? item.sizeBytes : 0;
    totalUploadBytes += size;
    const fmt = item.formatGroup ?? 'GSM';
    countsByFormat[fmt] = (countsByFormat[fmt] ?? 0) + 1;

    const dt = new Date(item.createdTime);
    if (Number.isNaN(dt.getTime())) continue;

    if (!earliestDate || dt < earliestDate) {
      earliestDate = dt;
    }

    const key = toLocalDateKey(dt);
    if (key === todayKey) todayRecordings += 1;
    if (key === yesterdayKey) yesterdayRecordings += 1;

    if (dt.getFullYear() === currentYear && dt.getMonth() === currentMonth) {
      monthRecordings += 1;
    } else if (dt.getFullYear() === prevMonthYear && dt.getMonth() === prevMonth) {
      prevMonthRecordings += 1;
    }

    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.bytes += size;
      bucket.count += 1;
    } else if (dt >= prev7CutoffStart && dt < last7CutoffStart) {
      prev7DaysBytes += size;
    }
  }

  let last7DaysTotalBytes = 0;
  for (const b of dayBuckets) {
    b.gb = Number((b.bytes / 1024 ** 3).toFixed(3));
    last7DaysTotalBytes += b.bytes;
  }

  const totalRecordings = recordings.length;
  const distribution: FormatDistributionItem[] = (
    ['MP4', 'GSM', 'Lainnya'] as AudioFormatGroup[]
  ).map((format) => {
    const count = countsByFormat[format];
    const percentage =
      totalRecordings > 0 ? Number(((count / totalRecordings) * 100).toFixed(1)) : 0;
    return {
      format,
      count,
      percentage,
      color: FORMAT_COLORS[format],
    };
  });

  const manualTotalBytes = Math.max(1, options.storageLimitGb) * 1024 ** 3;
  const driveLimit = options.driveQuota?.limitBytes ?? 0;
  const driveUsed = options.driveQuota?.usageBytes ?? 0;

  const storageTotalBytes =
    options.useDriveQuota && driveLimit > 0 ? driveLimit : manualTotalBytes;
  const storageUsedBytes =
    options.useDriveQuota && driveUsed > 0 ? driveUsed : totalUploadBytes;
  const storageUsedPct =
    storageTotalBytes > 0
      ? Math.min(100, Number(((storageUsedBytes / storageTotalBytes) * 100).toFixed(1)))
      : 0;

  const hasRecordings = recordings.length > 0;
  const startRef = earliestDate ?? options.sessionStartedAt ?? now;
  const diffDays = hasRecordings
    ? Math.max(
        1,
        Math.ceil((now.getTime() - startRef.getTime()) / (1000 * 60 * 60 * 24))
      )
    : 0;

  let systemStatus: DashboardStats['systemStatus'] = 'Aman';
  let systemStatusText = 'Berjalan dengan normal';

  if (options.connectionError) {
    systemStatus = 'Perhatian';
    systemStatusText = 'Sinkronisasi perlu diperiksa';
  } else if (!options.isConnected) {
    systemStatus = 'Terputus';
    systemStatusText = 'Belum terhubung ke folder Google Drive';
  } else if (storageUsedPct >= 90) {
    systemStatus = 'Perhatian';
    systemStatusText = 'Penyimpanan hampir penuh';
  } else if (storageUsedPct >= 80) {
    systemStatus = 'Perhatian';
    systemStatusText = 'Penyimpanan mendekati penuh';
  }

  return {
    totalRecordings,
    todayRecordings,
    monthRecordings,
    totalUploadBytes,
    growthTotalPct:
      totalRecordings > 0 ? computeGrowthPct(monthRecordings, prevMonthRecordings) : 0,
    growthTodayPct: computeGrowthPct(todayRecordings, yesterdayRecordings),
    growthMonthPct: computeGrowthPct(monthRecordings, prevMonthRecordings),
    growthUploadPct: computeGrowthPct(last7DaysTotalBytes, prev7DaysBytes),
    last7Days: dayBuckets,
    last7DaysTotalBytes,
    distribution,
    storageUsedBytes,
    storageTotalBytes,
    storageUsedPct,
    systemStatus,
    systemStatusText,
    uptimeDays: diffDays,
    uptimeSinceLabel: hasRecordings
      ? `Sejak ${formatDateShortID(startRef)} ${startRef.getFullYear()}`
      : 'Belum ada data',
  };
}
