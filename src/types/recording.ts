export type AudioFormatGroup = 'MP4' | 'GSM' | 'Lainnya';

export type DriveConnectionMode = 'none' | 'oauth' | 'apikey' | 'apps_script';

export interface DriveSettings {
  mode: DriveConnectionMode;
  clientId: string;
  apiKey: string;
  appsScriptUrl: string;
  folderInput: string;
  folderId: string;
  folderName: string;
  resourceKey?: string;
  includeSubfolders: boolean;
  allowedExtensions: string[];
  autoRefreshSeconds: number;
  organizationName: string;
  appName: string;
  appSubtitle: string;
  storageLimitGb: number;
  useDriveQuota: boolean;
}

export interface DriveUserProfile {
  name: string;
  email: string;
  picture?: string;
}

export interface DriveFolderItem {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface DriveStorageQuota {
  limitBytes: number;
  usageBytes: number;
  usageInDriveBytes: number;
}

export interface RecordingItem {
  id: string;
  name: string;
  formatGroup: AudioFormatGroup;
  mimeType: string;
  sizeBytes: number;
  durationSeconds?: number;
  createdTime: string;
  modifiedTime: string;
  destinationNumber?: string;
  folderDate?: string;
  folderPath?: string;
  folderSlot?: 1 | 2;
  sourceFolderName?: string;
  webViewLink?: string;
  webContentLink?: string;
  streamUrl?: string;
  source: 'google_drive';
}

export interface RecordingTrashItem {
  trashKey: string;
  recordingId: string;
  folderId: string;
  metadata?: RecordingItem;
  ownerUserId: string;
  ownerName: string;
  deletedByUserId: string;
  deletedByName: string;
  deletedAt: string;
  isPurged: boolean;
}

export interface DailyUploadPoint {
  dateKey: string;
  label: string;
  bytes: number;
  gb: number;
  count: number;
  isToday: boolean;
}

export interface FormatDistributionItem {
  format: AudioFormatGroup;
  count: number;
  percentage: number;
  color: string;
}

export interface DashboardStats {
  totalRecordings: number;
  todayRecordings: number;
  monthRecordings: number;
  totalUploadBytes: number;
  growthTotalPct: number;
  growthTodayPct: number;
  growthMonthPct: number;
  growthUploadPct: number;
  last7Days: DailyUploadPoint[];
  last7DaysTotalBytes: number;
  distribution: FormatDistributionItem[];
  storageUsedBytes: number;
  storageTotalBytes: number;
  storageUsedPct: number;
  systemStatus: 'Aman' | 'Perhatian' | 'Terputus';
  systemStatusText: string;
  uptimeDays: number;
  uptimeSinceLabel: string;
}
