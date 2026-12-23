import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  ChevronDown,
  Cloud,
  CloudOff,
  Crown,
  LayoutGrid,
  LogIn,
  RefreshCw,
  Settings,
  Trash2,
  Download,
  User,
  Users,
} from 'lucide-react';
import type { DriveConnectionMode, DriveUserProfile } from '../types/recording';
import type { AppUser } from '../types/user';

export type ActiveTab = 'dashboard' | 'recording' | 'setting' | 'trash' | 'downloads';

interface NavbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  appName: string;
  appSubtitle: string;
  organizationName: string;
  connectionMode: DriveConnectionMode;
  isConnected: boolean;
  userProfile: DriveUserProfile | null;
  activeUser: AppUser;
  onOpenUserSettings: () => void;
  onOpenAccountSwitch: () => void;
  onRefresh: () => void;
  isSyncing: boolean;
}

export function Navbar({
  activeTab,
  onSelectTab,
  appName,
  appSubtitle,
  organizationName,
  connectionMode,
  isConnected,
  userProfile,
  activeUser,
  onOpenUserSettings,
  onOpenAccountSwitch,
  onRefresh,
  isSyncing,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const canAccessSetting =
    activeUser.role === 'Super Admin' || activeUser.role === 'Admin';
  const isSuperAdmin = activeUser.role === 'Super Admin';

  const navItems: { id: ActiveTab; label: string; icon: typeof LayoutGrid }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
    { id: 'recording', label: 'Recording', icon: AudioLines },
    ...(isSuperAdmin
      ? [{ id: 'downloads' as const, label: 'Riwayat Unduh', icon: Download }]
      : []),
    { id: 'trash', label: 'Sampah', icon: Trash2 },
    ...(canAccessSetting
      ? [{ id: 'setting' as const, label: 'Setting', icon: Settings }]
      : []),
  ];

  return (
    <header className="bg-[#081C3E] text-white">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Left: Brand + Nav Tabs */}
        <div className="flex items-center gap-6 sm:gap-10">
          <button
            type="button"
            onClick={() => onSelectTab('dashboard')}
            className="flex flex-col text-left leading-none focus:outline-none"
          >
            <span className="text-[17px] font-extrabold tracking-wide text-white">
              {appName || 'JASVICALL'}
            </span>
            <span className="mt-0.5 text-[12px] font-medium tracking-[0.22em] text-slate-300">
              {appSubtitle || 'RECORDER'}
            </span>
          </button>

          <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="Navigasi utama">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors sm:px-4 ${
                    isActive
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="hidden xs:inline sm:inline">{item.label}</span>
                  {item.id === 'setting' && (
                    <span
                      title={
                        isConnected
                        ? (isSuperAdmin ? 'Google Drive Terhubung' : 'Koneksi Terhubung')
                          : (isSuperAdmin ? 'Belum Terhubung ke Google Drive' : 'Koneksi belum terhubung')
                      }
                      className={`h-2 w-2 rounded-full ${
                        isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Org / Active Account + User Menu */}
        <div className="flex items-center gap-3 sm:gap-4" ref={menuRef}>
          <div className="hidden text-right leading-tight md:block">
            <div className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
              {activeUser.name || organizationName || 'LPN YOGYAKARTA'}
            </div>
            <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold tracking-wide text-purple-300 uppercase">
              {activeUser.role === 'Super Admin' && (
                <Crown className="h-3 w-3 text-amber-300" />
              )}
              <span>{activeUser.role}</span>
            </div>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="flex items-center gap-1.5 rounded-full p-0.5 transition hover:opacity-90 focus:outline-none"
              aria-expanded={menuOpen}
              aria-label="Menu akun dan koneksi"
            >
              <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-white text-[#081C3E] ring-2 ring-white/20">
                {userProfile?.picture ? (
                  <img
                    src={userProfile.picture}
                    alt={userProfile.name}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <User className="h-5 w-5" />
                )}
              </div>
              <ChevronDown className="h-4 w-4 text-slate-300" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-2 text-slate-800 shadow-xl">
                <div className="border-b border-slate-100 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
                      {activeUser.unit || organizationName || 'LPN YOGYAKARTA'}
                    </p>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        activeUser.role === 'Super Admin'
                          ? 'bg-purple-100 text-purple-700'
                          : 'bg-blue-50 text-[#2563EB]'
                      }`}
                    >
                      {activeUser.role === 'Super Admin' && (
                        <Crown className="h-3 w-3" />
                      )}
                      {activeUser.role}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {activeUser.name}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    @{activeUser.username}
                    {userProfile?.email ? ` • ${userProfile.email}` : ''}
                  </p>
                  {activeUser.role === 'Super Admin' && (
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium bg-slate-100">
                      {isConnected ? (
                        <>
                          <Cloud className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="text-emerald-700">
                            Google Drive ({connectionMode.toUpperCase()})
                          </span>
                        </>
                      ) : (
                        <>
                          <CloudOff className="h-3.5 w-3.5 text-amber-600" />
                          <span className="text-amber-700">Belum Terhubung</span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-1 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onRefresh();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100"
                  >
                    <RefreshCw
                      className={`h-4 w-4 text-slate-500 ${isSyncing ? 'animate-spin' : ''}`}
                    />
                    <span>Sinkronkan Data Sekarang</span>
                  </button>
                  {canAccessSetting && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onSelectTab('setting');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100"
                      >
                        <Settings className="h-4 w-4 text-slate-500" />
                        <span>{isSuperAdmin ? 'Pengaturan Google Drive' : 'Pengaturan Koneksi'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenUserSettings();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100"
                      >
                        <Users className="h-4 w-4 text-slate-500" />
                        <span>Pengaturan Pengguna</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAccountSwitch();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100"
                  >
                    <LogIn className="h-4 w-4 text-slate-500" />
                    <span>Ganti / Login Akun</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
