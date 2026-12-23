import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectAudioFormatGroup,
  fetchDriveRecordings,
} from '../src/services/googleDrive.ts';
import {
  DEFAULT_SETTINGS,
  extractFolderId,
  extractResourceKey,
} from '../src/services/settingsStorage.ts';
import { calculateDashboardStats } from '../src/services/statsCalculator.ts';
import {
  authenticateUser,
  createUserAccount,
  DEFAULT_SUPER_ADMIN,
  deleteUserAccount,
  getUserDriveFolders,
  loadUsers,
  updateUserAccount,
} from '../src/services/userStorage.ts';
import type { RecordingItem } from '../src/types/recording.ts';

test('extractFolderId parses Drive folder URLs and raw IDs', () => {
  assert.equal(
    extractFolderId(
      'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQr?usp=sharing'
    ),
    '1AbCdEfGhIjKlMnOpQr'
  );
  assert.equal(
    extractFolderId('https://drive.google.com/drive/u/0/folders/1XyZ_987-654'),
    '1XyZ_987-654'
  );
  assert.equal(
    extractFolderId('https://drive.google.com/open?id=1FolderIdParam123'),
    '1FolderIdParam123'
  );
  assert.equal(extractFolderId('  1RawFolderId999  '), '1RawFolderId999');
  assert.equal(
    extractResourceKey(
      'https://drive.google.com/drive/folders/1AbC?usp=sharing&resourcekey=0-XYZ123'
    ),
    '0-XYZ123'
  );
});

test('detectAudioFormatGroup classifies MP3, WAV, MP4, M4A, and Lainnya', () => {
  assert.equal(detectAudioFormatGroup('rekaman_01.mp3', 'audio/mpeg'), 'MP3');
  assert.equal(detectAudioFormatGroup('rekaman_02.wav', 'audio/wav'), 'WAV');
  assert.equal(detectAudioFormatGroup('rekaman_03.mp4', 'video/mp4'), 'MP4');
  assert.equal(detectAudioFormatGroup('rekaman_04.m4a', 'audio/mp4'), 'M4A');
  assert.equal(detectAudioFormatGroup('rekaman_05.ogg', 'audio/ogg'), 'Lainnya');
});

test('fetchDriveRecordings enforces folder-only sync in oauth mode', async () => {
  await assert.rejects(
    () =>
      fetchDriveRecordings(
        {
          ...DEFAULT_SETTINGS,
          mode: 'oauth',
          folderInput: '',
          folderId: '',
        },
        'fake-token'
      ),
    /Folder Google Drive wajib diisi/i
  );
});

test('calculateDashboardStats computes totals, 7-day chart, and format distribution', () => {
  const now = new Date('2025-05-26T10:30:45+07:00');
  const recordings: RecordingItem[] = [
    {
      id: '1',
      name: 'rekaman_20250526_0800.mp3',
      formatGroup: 'MP3',
      mimeType: 'audio/mpeg',
      sizeBytes: 1024 * 1024 * 500,
      createdTime: '2025-05-26T08:00:00+07:00',
      modifiedTime: '2025-05-26T08:00:00+07:00',
      source: 'google_drive',
    },
    {
      id: '2',
      name: 'rekaman_20250525_1400.wav',
      formatGroup: 'WAV',
      mimeType: 'audio/wav',
      sizeBytes: 1024 * 1024 * 300,
      createdTime: '2025-05-25T14:00:00+07:00',
      modifiedTime: '2025-05-25T14:00:00+07:00',
      source: 'google_drive',
    },
    {
      id: '3',
      name: 'rekaman_20250520_0900.m4a',
      formatGroup: 'M4A',
      mimeType: 'audio/mp4',
      sizeBytes: 1024 * 1024 * 200,
      createdTime: '2025-05-20T09:00:00+07:00',
      modifiedTime: '2025-05-20T09:00:00+07:00',
      source: 'google_drive',
    },
  ];

  const stats = calculateDashboardStats(recordings, {
    storageLimitGb: 100,
    useDriveQuota: false,
    isConnected: true,
    now,
  });

  assert.equal(stats.totalRecordings, 3);
  assert.equal(stats.todayRecordings, 1);
  assert.equal(stats.monthRecordings, 3);
  assert.equal(stats.totalUploadBytes, 1024 * 1024 * 1000);
  assert.equal(stats.last7Days.length, 7);
  assert.equal(stats.systemStatus, 'Aman');

  const mp3 = stats.distribution.find((d) => d.format === 'MP3');
  assert.equal(mp3?.count, 1);
  assert.equal(mp3?.percentage, 33.3);
});

test('calculateDashboardStats returns all zeros when cleared/empty', () => {
  const stats = calculateDashboardStats([], {
    storageLimitGb: 100,
    useDriveQuota: false,
    isConnected: false,
  });

  assert.equal(stats.totalRecordings, 0);
  assert.equal(stats.todayRecordings, 0);
  assert.equal(stats.monthRecordings, 0);
  assert.equal(stats.totalUploadBytes, 0);
  assert.equal(stats.storageUsedBytes, 0);
  assert.equal(stats.uptimeDays, 0);
  assert.equal(stats.systemStatus, 'Terputus');
});

test('legacy LPN YOGYA account is removed and user management creates, updates, authenticates, and protects last active Super Admin', () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
    configurable: true,
  });

  store.set(
    'jasvicall_users_v1',
    JSON.stringify([
      {
        id: 'user-superadmin-lpnyogya',
        username: 'lpnyogya',
        name: 'LPN YOGYA',
        email: 'superadmin@lpnyogya.local',
        unit: 'LPN YOGYAKARTA',
        role: 'Super Admin',
        password: 'admin123',
        isActive: true,
        createdAt: '2025-05-11T00:00:00.000Z',
      },
    ])
  );

  const loaded = loadUsers();
  assert.equal(loaded.some((u) => u.username === 'lpnyogya'), false);
  assert.equal(loaded[0]?.username, 'superadmin');
  assert.equal(loaded[0]?.role, 'Super Admin');

  const { users: afterCreate, created } = createUserAccount(loaded, {
    name: 'Operator Shift 1',
    username: 'operator1',
    email: 'op1@jasvicall.local',
    unit: 'Pusat',
    role: 'Operator',
    password: 'pass1234',
    isActive: true,
    driveFolderInput:
      'https://drive.google.com/drive/folders/15OKrUkP7f0q5akYaJb5ZoEanCp2-HA_H?usp=sharing',
    driveFolderName: 'Lokasi Muffaindo Testing',
    driveFolderInput2:
      'https://drive.google.com/drive/folders/1OZTG8aapOO_He-j1Fo-oc_kttgwCssEr',
    driveFolderName2: 'Lokasi Cabang 2',
  });

  assert.equal(afterCreate.length, 2);
  assert.equal(created.username, 'operator1');
  assert.equal(created.driveFolderId, '15OKrUkP7f0q5akYaJb5ZoEanCp2-HA_H');
  assert.equal(created.driveFolderName, 'Lokasi Muffaindo Testing');
  assert.equal(created.driveFolderId2, '1OZTG8aapOO_He-j1Fo-oc_kttgwCssEr');
  assert.equal(created.driveFolderName2, 'Lokasi Cabang 2');
  assert.equal(getUserDriveFolders(created).length, 2);

  const authed = authenticateUser(afterCreate, 'operator1', 'pass1234');
  assert.equal(authed.id, created.id);
  assert.equal(authed.driveFolderId, '15OKrUkP7f0q5akYaJb5ZoEanCp2-HA_H');

  assert.throws(
    () =>
      updateUserAccount(afterCreate, DEFAULT_SUPER_ADMIN.id, {
        name: 'Super Admin',
        username: 'superadmin',
        email: 'superadmin@jasvicall.local',
        unit: 'Pusat',
        role: 'Viewer',
        isActive: false,
        driveFolderInput: '',
      }),
    /Minimal harus ada 1 akun Super Admin/i
  );

  assert.throws(
    () => deleteUserAccount(afterCreate, DEFAULT_SUPER_ADMIN.id, created.id),
    /Minimal harus ada 1 akun Super Admin/i
  );

  const afterDelete = deleteUserAccount(
    afterCreate,
    created.id,
    DEFAULT_SUPER_ADMIN.id
  );
  assert.equal(afterDelete.length, 1);
});
