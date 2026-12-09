import React, { useState } from 'react';
import { Loader2, Mail, Lock, ArrowRight, Sparkles, WifiOff, Fingerprint } from 'lucide-react';
import type { AuthActionResult } from '../hooks/useAuth';
import { isPasskeySupported, loginWithPasskey } from '../lib/passkeyApi';
import { BrandMark, BrandWordmark } from './BrandMark';

type AuthMode = 'signin' | 'signup' | 'magic';

interface AuthGateProps {
  isConfigured: boolean;
  isOnline: boolean;
  onSignIn: (email: string, password: string) => Promise<AuthActionResult>;
  onSignUp: (email: string, password: string) => Promise<AuthActionResult>;
  onMagicLink: (email: string) => Promise<AuthActionResult>;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  isConfigured,
  isOnline,
  onSignIn,
  onSignUp,
  onMagicLink,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPasskeyLoading, setIsPasskeyLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const passkeySupported = isPasskeySupported();

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handlePasskeyLogin = async () => {
    if (isPasskeyLoading || isSubmitting || !isOnline) return;
    setIsPasskeyLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await loginWithPasskey(email);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Login dengan sidik jari dibatalkan.';
      if (!msg.toLowerCase().includes('notallowederror') && !msg.toLowerCase().includes('aborted')) {
        setErrorMsg(msg);
      }
    } finally {
      setIsPasskeyLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || isSubmitting) return;
    if (mode !== 'magic' && password.length < 6) {
      setErrorMsg('Kata sandi minimal 6 karakter.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const result =
        mode === 'signin'
          ? await onSignIn(cleanEmail, password)
          : mode === 'signup'
            ? await onSignUp(cleanEmail, password)
            : await onMagicLink(cleanEmail);

      if (result.error) {
        setErrorMsg(result.error);
      } else if (result.info) {
        setInfoMsg(result.info);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-canvas text-ink px-4 py-8">
      <div className="w-full max-w-md mx-auto my-auto space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <BrandMark className="w-12 h-12" />
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-[30px] sm:leading-[38px]">
              <BrandWordmark className="text-2xl sm:text-[30px]" />
            </h1>
            <p className="text-[13px] leading-[18px] text-ink-muted">
              Setiap ide layak diselamatkan.
            </p>
          </div>
        </div>

        {!isOnline && (
          <div className="rounded-2xl bg-tint border border-line px-4 py-3 text-xs font-medium text-ink flex items-center gap-2.5">
            <WifiOff className="w-4 h-4 shrink-0 text-brand-text" />
            <span>Koneksi internet diperlukan untuk masuk atau mendaftar akun.</span>
          </div>
        )}

        <div className="rounded-card bg-surface border border-line p-5 sm:p-6 space-y-5">
          {!isConfigured ? (
            <div className="space-y-2 text-sm text-ink-soft leading-relaxed">
              <h2 className="font-display text-base font-bold text-ink">
                Konfigurasi Supabase belum lengkap
              </h2>
              <p>
                Tambahkan <code className="font-mono text-xs">VITE_SUPABASE_URL</code> dan{' '}
                <code className="font-mono text-xs">VITE_SUPABASE_PUBLISHABLE_KEY</code> pada berkas{' '}
                <code className="font-mono text-xs">.env.local</code> untuk mengaktifkan autentikasi.
              </p>
            </div>
          ) : (
            <>
              {/* Mode Tabs */}
              <div
                role="tablist"
                aria-label="Metode autentikasi"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-subtle border border-line"
              >
                {(
                  [
                    { id: 'signin', label: 'Masuk' },
                    { id: 'signup', label: 'Daftar' },
                    { id: 'magic', label: 'Tautan' },
                  ] as { id: AuthMode; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={mode === tab.id}
                    onClick={() => switchMode(tab.id)}
                    className={`min-h-[40px] px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      mode === tab.id
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="block text-xs font-medium text-ink-soft">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-canvas/70 border border-line text-base leading-6 text-ink placeholder:text-ink-muted focus:outline-none focus:border-brand"
                    />
                  </div>
                </div>

                {mode !== 'magic' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-medium text-ink-soft"
                    >
                      Kata sandi
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-password"
                        type="password"
                        required
                        minLength={6}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-canvas/70 border border-line text-base leading-6 text-ink placeholder:text-ink-muted focus:outline-none focus:border-brand"
                      />
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <p
                    role="alert"
                    className="rounded-xl bg-danger-bg px-3.5 py-2.5 text-xs text-danger leading-relaxed"
                  >
                    {errorMsg}
                  </p>
                )}

                {infoMsg && (
                  <p
                    role="status"
                    className="rounded-xl bg-tint border border-line px-3.5 py-2.5 text-xs text-accent-text leading-relaxed"
                  >
                    {infoMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || isPasskeyLoading || !isOnline}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-pill bg-brand hover:bg-brand-hover text-brand-fg text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.99] transition-all cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : mode === 'magic' ? (
                    <Sparkles className="w-4 h-4" />
                  ) : (
                    <ArrowRight className="w-4 h-4" />
                  )}
                  <span>
                    {mode === 'signin'
                      ? 'Masuk'
                      : mode === 'signup'
                        ? 'Buat Akun'
                        : 'Kirim Tautan Masuk'}
                  </span>
                </button>
              </form>

              {mode === 'signin' && passkeySupported && (
                <div className="pt-2 border-t border-line space-y-2.5">
                  <button
                    type="button"
                    disabled={isPasskeyLoading || isSubmitting || !isOnline}
                    onClick={() => void handlePasskeyLogin()}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-pill bg-accent hover:bg-accent-hover text-accent-fg text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.99] transition-all cursor-pointer"
                  >
                    {isPasskeyLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Fingerprint className="w-4 h-4 shrink-0" />
                    )}
                    <span>Masuk dengan Sidik Jari</span>
                  </button>
                  <p className="text-[11px] text-center text-ink-muted">
                    Gunakan sidik jari atau Face ID yang sudah Anda daftarkan di Pengaturan.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <footer className="pt-6 text-center text-[13px] leading-[18px] text-ink-muted">
        <p>© {new Date().getFullYear()} Amanlintas · Setiap ide layak diselamatkan.</p>
      </footer>
    </div>
  );
};

