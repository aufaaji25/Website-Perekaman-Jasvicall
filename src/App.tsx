import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountSwitchModal } from './components/AccountSwitchModal';
import { DashboardPage } from './components/DashboardPage';
import { Navbar, type ActiveTab } from './components/Navbar';
import { RecordingPage } from './components/RecordingPage';
import { TrashPage } from './components/TrashPage';
import { DownloadHistoryPage } from './components/DownloadHistoryPage';
import { recordDownload } from './services/downloadHistory';
import { SettingPage, type SettingSubTab } from './components/SettingPage';
import {
  fetchDriveRecordingsForFolders,
  fetchGoogleUserProfile,
  requestGoogleOAuthToken,
} from './services/googleDrive';
import {
  clearAllStoredData,
  clearOAuthSession,
  loadOAuthToken,
  loadSettings,
  loadUserProfile,
  resetSettingsInSql,
  saveOAuthToken,
  saveSettings,
  saveSettingsInSql,
  saveUserProfile,
  syncAndLoadSettingsFromSql,
} from './services/settingsStorage';
import { calculateDashboardStats } from './services/statsCalculator';
import {
  loadRecordingTrash,
  loadCachedRecordingTrash,
  makeRecordingTrashKey,
  moveRecordingsToTrash,
  purgeTrashItems,
  restoreTrashItems,
} from './services/recordingTrash';
import {
  createUserInSql,
  DEFAULT_SUPER_ADMIN,
  deleteUserInSql,
  getUserDriveFolders,
  loadUsers,
  loginUserInSql,
  resetUsersInSql,
  saveActiveUserId,
  saveUsers,
  syncAndLoadUsersFromSql,
  updateUserInSql,
} from './services/userStorage';
import type {
  DriveSettings,
  DriveStorageQuota,
  DriveUserProfile,
  RecordingItem,
  RecordingTrashItem,
} from './types/recording';
import type {
  AppUser,
  CreateUserInput,
  UpdateUserInput,
} from './types/user';

export function App() {
  const syncRequestId = useRef(0);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [settingSubTab, setSettingSubTab] = useState<SettingSubTab>('drive');
  const [showAccountModal, setShowAccountModal] = useState(false);

  const [settings, setSettings] = useState<DriveSettings>(() => {
    const loaded = loadSettings();
    if (loaded.folderId) {
      return {
        ...loaded,
        folderInput: '',
        folderId: '',
        folderName: '',
        resourceKey: '',
      };
    }
    return loaded;
  });

  const [users, setUsers] = useState<AppUser[]>(() => {
    const loadedUsers = loadUsers();
    const legacySettings = loadSettings();
    if (legacySettings.folderId) {
      const targetIdx = loadedUsers.findIndex(
        (u) => u.role === 'Super Admin' && !u.driveFolderId
      );
      if (targetIdx !== -1) {
        const migrated = loadedUsers.map((u, idx) =>
          idx === targetIdx
            ? {
                ...u,
                driveFolderInput:
                  legacySettings.folderInput || legacySettings.folderId,
                driveFolderId: legacySettings.folderId,
                driveFolderName: legacySettings.folderName || '',
                driveResourceKey: legacySettings.resourceKey || '',
              }
            : u
        );
        saveUsers(migrated);
        saveSettings({
          ...legacySettings,
          folderInput: '',
          folderId: '',
          folderName: '',
          resourceKey: '',
        });
        return migrated;
      }
    }
    return loadedUsers;
  });

  // Require credentials on every fresh page load; only keep the selected ID
  // for the lifetime of this in-memory app session.
  const [activeUserId, setActiveUserId] = useState<string>('');
  const [userStorageMode, setUserStorageMode] = useState<'mysql' | 'local'>(
    'local'
  );
  const [settingsStorageMode, setSettingsStorageMode] = useState<
    'mysql' | 'local'
  >('local');

  const activeUser = useMemo(
    () =>
      users.find((u) => u.id === activeUserId && u.isActive) ??
      users.find((u) => u.role === 'Super Admin' && u.isActive) ??
      users.find((u) => u.isActive) ??
      DEFAULT_SUPER_ADMIN,
    [users, activeUserId]
  );

  const effectiveSettings = useMemo<DriveSettings>(
    () => ({
      ...settings,
      folderInput: activeUser.driveFolderInput || '',
      folderId: activeUser.driveFolderId || '',
      folderName: activeUser.driveFolderName || '',
      resourceKey: activeUser.driveResourceKey || '',
      autoRefreshSeconds: activeUser.autoRefreshSeconds ?? 0,
      storageLimitGb: activeUser.storageLimitGb ?? 100,
      useDriveQuota: activeUser.useDriveQuota ?? true,
    }),
    [settings, activeUser]
  );
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    loadOAuthToken()
  );
  const [userProfile, setUserProfile] = useState<DriveUserProfile | null>(() =>
    loadUserProfile()
  );

  const [driveRecordings, setDriveRecordings] = useState<RecordingItem[]>([]);
  const [trashItems, setTrashItems] = useState<RecordingTrashItem[]>(
    () => loadCachedRecordingTrash().items
  );
  const [hiddenRecordingKeys, setHiddenRecordingKeys] = useState<string[]>(
    () => loadCachedRecordingTrash().hiddenKeys
  );
  const [driveQuota, setDriveQuota] = useState<DriveStorageQuota | null>(null);
  const [resolvedFolderName, setResolvedFolderName] = useState<string | undefined>(
    undefined
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date>(() => new Date());
  const [sessionStartedAt] = useState<Date>(() => new Date());

  const activeFolders = useMemo(
    () => getUserDriveFolders(activeUser),
    [activeUser]
  );

  useEffect(() => {
    void loadRecordingTrash()
      .then((state) => {
        setTrashItems(state.items);
        setHiddenRecordingKeys(state.hiddenKeys);
      })
      .catch(() => {});
  }, []);

  const isDriveMode = effectiveSettings.mode !== 'none';
  const hasValidConfig = useMemo(() => {
    if (effectiveSettings.mode === 'oauth')
      return Boolean(
        activeUser.role === 'Super Admin' &&
          activeUser.id === activeUserId &&
          accessToken &&
          activeFolders.length > 0
      );
    if (effectiveSettings.mode === 'apikey')
      return activeFolders.length > 0;
    if (effectiveSettings.mode === 'apps_script')
      return Boolean(effectiveSettings.appsScriptUrl.trim());
    return false;
  }, [effectiveSettings.mode, effectiveSettings.appsScriptUrl, accessToken, activeFolders, activeUser, activeUserId]);
  const isConnected = hasValidConfig && !syncError;

  const syncFromDrive = useCallback(
    async (
      targetSettings: DriveSettings,
      token: string | null,
      targetUser?: AppUser
    ) => {
      const requestId = ++syncRequestId.current;
      const userObj = targetUser ?? activeUser;
      const folderSlots = getUserDriveFolders(userObj);
      if (targetSettings.mode === 'none' || folderSlots.length === 0) {
        setDriveRecordings([]);
        setDriveQuota(null);
        setResolvedFolderName(undefined);
        setSyncError(null);
        setLastUpdatedAt(new Date());
        return;
      }

      setIsSyncing(true);
      setSyncError(null);
      try {
        const result = await fetchDriveRecordingsForFolders(
          targetSettings,
          folderSlots,
          token
        );
        if (requestId !== syncRequestId.current) return;
        setDriveRecordings((current) => {
          const knownKeys = new Set(
            current.map((item) => `${item.folderSlot ?? 1}:${item.id}`)
          );
          const onlyNewRecordings = result.recordings.filter(
            (item) => !knownKeys.has(`${item.folderSlot ?? 1}:${item.id}`)
          );
          return [...current, ...onlyNewRecordings].sort(
            (a, b) =>
              new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime()
          );
        });
        setDriveQuota(result.quota);

        const nonEmptyNames = result.folderNames.filter(Boolean);
        if (nonEmptyNames.length > 0) {
          setResolvedFolderName(nonEmptyNames.join(' + '));
        }

        const name1 = result.folderNamesBySlot[1] || '';
        const name2 = result.folderNamesBySlot[2] || '';
        if (
          (name1 && !userObj.driveFolderName) ||
          (name2 && !userObj.driveFolderName2)
        ) {
          setUsers((prev) => {
            const idx = prev.findIndex((u) => u.id === userObj.id);
            if (idx === -1) return prev;
            const cur = prev[idx];
            const nextName1 = cur.driveFolderName || name1;
            const nextName2 = cur.driveFolderName2 || name2;
            if (
              nextName1 === cur.driveFolderName &&
              nextName2 === cur.driveFolderName2
            ) {
              return prev;
            }
            const updated = prev.map((u, i) =>
              i === idx
                ? {
                    ...u,
                    driveFolderName: nextName1,
                    driveFolderName2: nextName2,
                  }
                : u
            );
            saveUsers(updated);
            window.setTimeout(() => {
              void updateUserInSql(updated, cur.id, {
                username: cur.username,
                name: cur.name,
                email: cur.email,
                unit: cur.unit,
                role: cur.role,
                isActive: cur.isActive,
                driveFolderInput: cur.driveFolderInput,
                driveFolderName: nextName1,
                driveFolderInput2: cur.driveFolderInput2,
                driveFolderName2: nextName2,
                autoRefreshSeconds: cur.autoRefreshSeconds ?? 0,
                storageLimitGb: cur.storageLimitGb ?? 100,
                useDriveQuota: cur.useDriveQuota ?? true,
              }).catch(() => {});
            }, 0);
            return updated;
          });
        }

        setLastUpdatedAt(new Date());
      } catch (err) {
        if (requestId !== syncRequestId.current) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan data dari Google Drive.';
        setSyncError(msg);
        throw err;
      } finally {
        if (requestId === syncRequestId.current) setIsSyncing(false);
      }
    },
    [activeUser]
  );

  // Sync users and Drive settings with SQL database (jasvicall_db) on startup
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void Promise.all([
        syncAndLoadUsersFromSql(users),
        syncAndLoadSettingsFromSql(settings),
      ])
        .then(([usersRes, settingsRes]) => {
          setUsers(usersRes.users);
          setUserStorageMode(usersRes.isSql ? 'mysql' : 'local');

          setSettings(settingsRes.settings);
          setSettingsStorageMode(settingsRes.isSql ? 'mysql' : 'local');

          const currentUser =
            usersRes.users.find(
              (u) => u.id === activeUserId && u.isActive
            ) ??
            usersRes.users.find(
              (u) => u.role === 'Super Admin' && u.isActive
            ) ??
            usersRes.users.find((u) => u.isActive);

          if (currentUser) {
            const currentFolders = getUserDriveFolders(currentUser);
            const canAutoSync =
              (settingsRes.settings.mode === 'oauth' &&
                Boolean(accessToken && currentFolders.length > 0)) ||
              (settingsRes.settings.mode === 'apikey' &&
                currentFolders.length > 0) ||
              (settingsRes.settings.mode === 'apps_script' &&
                Boolean(settingsRes.settings.appsScriptUrl.trim()));
            if (canAutoSync) {
              void syncFromDrive(
                settingsRes.settings,
                accessToken,
                currentUser
              ).catch(() => {});
            }
          }
        })
        .catch(() => {
          // Keep local fallback if SQL server is unavailable
        });
    }, 0);
    return () => window.clearTimeout(timer);
    // Run once on mount to load/sync users and settings from SQL
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync automatically whenever active account or its assigned Drive folders change
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDriveRecordings([]);
      const names = getUserDriveFolders(activeUser)
        .map((f) => f.folderName)
        .filter(Boolean);
      setResolvedFolderName(names.length > 0 ? names.join(' + ') : undefined);
      setSyncError(null);
      if (isDriveMode && hasValidConfig) {
        void syncFromDrive(effectiveSettings, accessToken, activeUser).catch(
          () => {
            // Error already stored in syncError
          }
        );
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // Re-run when active account or its assigned folders change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeUser.id,
    activeUser.driveFolderId,
    activeUser.driveResourceKey,
    activeUser.driveFolderId2,
    activeUser.driveResourceKey2,
  ]);

  // Optional auto-refresh interval
  useEffect(() => {
    if (effectiveSettings.autoRefreshSeconds <= 0) return;
    const timer = window.setInterval(() => {
      if (effectiveSettings.mode !== 'none' && hasValidConfig) {
        void syncFromDrive(
          effectiveSettings,
          accessToken,
          activeUser
        ).catch(() => {});
      }
    }, effectiveSettings.autoRefreshSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [
    effectiveSettings,
    accessToken,
    hasValidConfig,
    activeUser,
    syncFromDrive,
  ]);

  const handleSaveSettings = async (next: DriveSettings) => {
    if (next.mode === 'oauth' && activeUser.role !== 'Super Admin') {
      throw new Error('Hanya Super Admin yang dapat mengatur atau menggunakan OAuth.');
    }
    const cleanGlobal: DriveSettings = {
      ...next,
      folderInput: '',
      folderId: '',
      folderName: '',
      resourceKey: '',
      autoRefreshSeconds: settings.autoRefreshSeconds,
      storageLimitGb: settings.storageLimitGb,
      useDriveQuota: settings.useDriveQuota,
    };
    const savedRes = await saveSettingsInSql(cleanGlobal);
    setSettings(savedRes.settings);
    setSettingsStorageMode(savedRes.isSql ? 'mysql' : 'local');

    if (savedRes.settings.mode === 'none') {
      setDriveRecordings([]);
      setDriveQuota(null);
      setResolvedFolderName(undefined);
      setSyncError(null);
      setLastUpdatedAt(new Date());
      return;
    }
    if (activeFolders.length === 0) {
      setDriveRecordings([]);
      setSyncError(null);
      return;
    }
    await syncFromDrive(savedRes.settings, accessToken, activeUser);
  };

  const handleConnectOAuth = async (
    clientId: string,
    draftSettings: DriveSettings
  ) => {
    if (activeUser.role !== 'Super Admin' || activeUser.id !== activeUserId) {
      throw new Error('Login sebagai Super Admin untuk menggunakan OAuth.');
    }

    const nextSettings: DriveSettings = {
      ...draftSettings,
      mode: 'oauth',
      clientId: clientId.trim(),
      folderInput: '',
      folderId: '',
      folderName: '',
      resourceKey: '',
    };
    const savedRes = await saveSettingsInSql(nextSettings);
    setSettings(savedRes.settings);
    setSettingsStorageMode(savedRes.isSql ? 'mysql' : 'local');

    const { accessToken: newToken, expiresIn } = await requestGoogleOAuthToken(
      clientId,
      activeUser.id
    );
    saveOAuthToken(newToken, expiresIn);
    setAccessToken(newToken);

    try {
      const profile = await fetchGoogleUserProfile(newToken);
      saveUserProfile(profile);
      setUserProfile(profile);
    } catch {
      // Non-fatal if userinfo fails
    }

    if (activeFolders.length > 0) {
      await syncFromDrive(savedRes.settings, newToken, activeUser);
    }
  };

  const handleDisconnectOAuth = () => {
    clearOAuthSession();
    setAccessToken(null);
    setUserProfile(null);
    setDriveQuota(null);
    setDriveRecordings([]);
    setSyncError(null);
  };

  const handleClearAllData = async () => {
    clearAllStoredData();
    const [resetUsers, resetSettings] = await Promise.all([
      resetUsersInSql(),
      resetSettingsInSql(),
    ]);
    setUsers(resetUsers.users);
    setActiveUserId(resetUsers.activeUserId);
    setUserStorageMode(resetUsers.isSql ? 'mysql' : 'local');
    setSettings(resetSettings.settings);
    setSettingsStorageMode(resetSettings.isSql ? 'mysql' : 'local');
    setAccessToken(null);
    setUserProfile(null);
    setDriveQuota(null);
    setDriveRecordings([]);
    setResolvedFolderName(undefined);
    setSyncError(null);
    setLastUpdatedAt(new Date());
  };

  const handleCreateUser = async (input: CreateUserInput) => {
    const res = await createUserInSql(users, input);
    setUsers(res.users);
    setUserStorageMode(res.isSql ? 'mysql' : 'local');
  };

  const handleUpdateUser = async (userId: string, updates: UpdateUserInput) => {
    const res = await updateUserInSql(users, userId, updates);
    setUsers(res.users);
    setUserStorageMode(res.isSql ? 'mysql' : 'local');
  };

  const handleDeleteUser = async (userId: string) => {
    const res = await deleteUserInSql(users, userId, activeUser.id);
    setUsers(res.users);
    setUserStorageMode(res.isSql ? 'mysql' : 'local');
  };

  const handleTrashRecordings = async (items: RecordingItem[]) => {
    const entries = items.map((item) => {
      const slot = item.folderSlot ?? 1;
      const folder = activeFolders.find((candidate) => candidate.slotNumber === slot);
      if (!folder?.folderId) {
        throw new Error(`Folder ${slot} tidak ditemukan untuk rekaman ini.`);
      }
      return {
        item,
        folderId: folder.folderId,
        ownerUserId: activeUser.id,
        ownerName: activeUser.name,
        deletedByUserId: activeUser.id,
        deletedByName: activeUser.name,
      };
    });
    const state = await moveRecordingsToTrash(entries);
    setTrashItems(state.items);
    setHiddenRecordingKeys(state.hiddenKeys);
  };

  const handleRestoreTrash = async (keys: string[]) => {
    const state = await restoreTrashItems(keys);
    setTrashItems(state.items);
    setHiddenRecordingKeys(state.hiddenKeys);
  };

  const handlePurgeTrash = async (keys: string[]) => {
    const state = await purgeTrashItems(keys);
    setTrashItems(state.items);
    setHiddenRecordingKeys(state.hiddenKeys);
  };

  const handleSwitchUser = (userId: string) => {
    const target = users.find((u) => u.id === userId && u.isActive);
    if (!target) return;
    if (target.id !== activeUser.id) {
      clearOAuthSession();
      setAccessToken(null);
      setUserProfile(null);
      setDriveQuota(null);
      setDriveRecordings([]);
    }
    saveActiveUserId(target.id);
    setActiveUserId(target.id);
    if (
      (activeTab === 'setting' &&
        target.role !== 'Super Admin' &&
        target.role !== 'Admin') ||
      (activeTab === 'downloads' && target.role !== 'Super Admin')
    ) {
      setActiveTab('dashboard');
    }
  };

  const handleLoginAccount = async (username: string, password: string) => {
    const res = await loginUserInSql(users, username, password);
    const authed = res.user;
    clearOAuthSession();
    setAccessToken(null);
    setUserProfile(null);
    setDriveQuota(null);
    setDriveRecordings([]);
    setUserStorageMode(res.isSql ? 'mysql' : 'local');
    saveActiveUserId(authed.id);
    setActiveUserId(authed.id);
    if (
      (activeTab === 'setting' &&
        authed.role !== 'Super Admin' &&
        authed.role !== 'Admin') ||
      (activeTab === 'downloads' && authed.role !== 'Super Admin')
    ) {
      setActiveTab('dashboard');
    }
  };

  const handleRefresh = () => {
    if (effectiveSettings.mode === 'oauth' && activeUser.role !== 'Super Admin') {
      setLastUpdatedAt(new Date());
      return;
    }
    if (effectiveSettings.mode === 'none' || activeFolders.length === 0) {
      setLastUpdatedAt(new Date());
      return;
    }
    void syncFromDrive(effectiveSettings, accessToken, activeUser).catch(
      () => {}
    );
  };

  const activeRecordings = useMemo(
    () => {
      if (!isDriveMode || !isConnected) return [];
      const hidden = new Set(hiddenRecordingKeys);
      return driveRecordings.filter((item) => {
        const slot = item.folderSlot ?? 1;
        const folderId = activeFolders.find((folder) => folder.slotNumber === slot)?.folderId;
        return folderId !== undefined && folderId !== '' && !hidden.has(makeRecordingTrashKey(folderId, item.id));
      });
    },
    [isDriveMode, isConnected, driveRecordings, hiddenRecordingKeys, activeFolders]
  );

  const dashboardStats = useMemo(() => {
    return calculateDashboardStats(activeRecordings, {
      storageLimitGb: effectiveSettings.storageLimitGb,
      useDriveQuota: effectiveSettings.useDriveQuota,
      driveQuota,
      isConnected,
      connectionError: syncError,
      sessionStartedAt,
      now: lastUpdatedAt,
    });
  }, [
    activeRecordings,
    driveQuota,
    isConnected,
    syncError,
    effectiveSettings.storageLimitGb,
    effectiveSettings.useDriveQuota,
    sessionStartedAt,
    lastUpdatedAt,
  ]);

  if (!activeUserId) {
    return (
      <div className="min-h-screen bg-[#081C3E]">
        <AccountSwitchModal
          users={users}
          activeUser={DEFAULT_SUPER_ADMIN}
          onLogin={handleLoginAccount}
          onQuickSwitch={() => {}}
          onClose={() => {}}
          loginOnly
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#081C3E]">
      <Navbar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'setting') setSettingSubTab('drive');
          setActiveTab(tab);
        }}
        appName={settings.appName}
        appSubtitle={settings.appSubtitle}
        organizationName={settings.organizationName}
        connectionMode={settings.mode}
        isConnected={isConnected}
        userProfile={userProfile}
        activeUser={activeUser}
        onOpenUserSettings={() => {
          setSettingSubTab('users');
          setActiveTab('setting');
        }}
        onOpenAccountSwitch={() => setShowAccountModal(true)}
        onRefresh={handleRefresh}
        isSyncing={isSyncing}
      />

      <main className="min-h-[calc(100vh-4rem)] rounded-t-3xl bg-[#F4F7FB] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1440px]">
          {activeTab === 'dashboard' && (
            <DashboardPage
              stats={dashboardStats}
              lastUpdatedAt={lastUpdatedAt}
              isSyncing={isSyncing}
              onRefresh={handleRefresh}
              onOpenSettings={() => {
                setSettingSubTab(
                  activeUser.driveFolderId ? 'drive' : 'users'
                );
                setActiveTab('setting');
              }}
              connectionMode={effectiveSettings.mode}
              isConnected={isConnected}
              isSuperAdmin={activeUser.role === 'Super Admin'}
              folderName={
                resolvedFolderName || activeUser.driveFolderName || undefined
              }
              syncError={syncError}
            />
          )}

          {activeTab === 'recording' && (
            <RecordingPage
              recordings={activeRecordings}
              settings={effectiveSettings}
              accessToken={accessToken}
              isConnected={isConnected}
              isSuperAdmin={activeUser.role === 'Super Admin'}
              isSyncing={isSyncing}
              folderName={
                resolvedFolderName || activeUser.driveFolderName || undefined
              }
              driveFolders={activeFolders}
              onRefresh={handleRefresh}
              onTrashRecordings={handleTrashRecordings}
              onDownloaded={(item) => recordDownload(item, activeUser.name, activeUser.id)}
              onOpenSettings={() => {
                setSettingSubTab(
                  activeUser.driveFolderId ? 'drive' : 'users'
                );
                setActiveTab('setting');
              }}
            />
          )}

          {activeTab === 'trash' && (
            <TrashPage
              items={activeUser.role === 'Super Admin' ? trashItems : trashItems.filter((item) => item.ownerUserId === activeUser.id || item.deletedByUserId === activeUser.id)}
              onRestore={handleRestoreTrash}
              onPurge={handlePurgeTrash}
              canPurge={activeUser.role === 'Super Admin'}
            />
          )}
          {activeTab === 'downloads' && activeUser.role === 'Super Admin' && (
            <DownloadHistoryPage />
          )}

          {activeTab === 'setting' &&
            (activeUser.role === 'Super Admin' ||
              activeUser.role === 'Admin') && (
              <SettingPage
                subTab={settingSubTab}
                onChangeSubTab={setSettingSubTab}
                settings={effectiveSettings}
                accessToken={accessToken}
                userProfile={userProfile}
                isConnected={isConnected}
                isSyncing={isSyncing}
                syncError={syncError}
                onSaveSettings={handleSaveSettings}
                onConnectOAuth={handleConnectOAuth}
                onDisconnectOAuth={handleDisconnectOAuth}
                onClearAllData={handleClearAllData}
                onTestSync={(draft) => handleSaveSettings(draft)}
                users={users}
                activeUser={activeUser}
                userStorageMode={userStorageMode}
                settingsStorageMode={settingsStorageMode}
                onCreateUser={handleCreateUser}
                onUpdateUser={handleUpdateUser}
                onDeleteUser={handleDeleteUser}
                onSwitchUser={handleSwitchUser}
              />
            )}
        </div>
      </main>

      {showAccountModal && (
        <AccountSwitchModal
          users={users}
          activeUser={activeUser}
          onLogin={handleLoginAccount}
          onQuickSwitch={handleSwitchUser}
          onClose={() => setShowAccountModal(false)}
        />
      )}
    </div>
  );
}

export default App;
