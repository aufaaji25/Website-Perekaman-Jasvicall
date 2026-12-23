import { useState } from 'react';
import { AlertCircle, Crown, KeyRound, Loader2, LogIn, X } from 'lucide-react';
import type { AppUser } from '../types/user';

interface AccountSwitchModalProps {
  users: AppUser[];
  activeUser: AppUser;
  onLogin: (username: string, password: string) => Promise<void> | void;
  onQuickSwitch: (userId: string) => void;
  onClose: () => void;
  loginOnly?: boolean;
}

export function AccountSwitchModal({
  users,
  activeUser,
  onLogin,
  onQuickSwitch,
  onClose,
  loginOnly = false,
}: AccountSwitchModalProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await onLogin(username, password);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke akun.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-[#2563EB]" />
            <h2 className="text-base font-bold text-slate-900">
              {loginOnly ? 'Login JASVICALL' : 'Ganti / Login Akun'}
            </h2>
          </div>
          {!loginOnly && <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Username
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Contoh: superadmin"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Kata Sandi
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan kata sandi"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LogIn className="h-4 w-4" />
            )}
            <span>Masuk</span>
          </button>
        </form>

        {!loginOnly && activeUser.role === 'Super Admin' && users.length > 1 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold text-slate-500">
              Pindah Cepat (Mode Super Admin)
            </p>
            <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
              {users
                .filter((u) => u.isActive && u.id !== activeUser.id)
                .map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      onQuickSwitch(u.id);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left text-xs transition hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2 font-semibold text-slate-800">
                      {u.role === 'Super Admin' && (
                        <Crown className="h-3.5 w-3.5 text-purple-600" />
                      )}
                      {u.name} (@{u.username})
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {u.role}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
