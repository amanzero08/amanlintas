import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  ShieldCheck,
  Sun,
  Moon,
  Monitor,
  LogOut,
  Fingerprint,
  Trash2,
  Loader2,
  ChevronDown,
  RefreshCw,
  AlertTriangle,
  Sparkles,
  MapPin,
  Cloud,
  Mic,
  Type,
} from 'lucide-react';
import {
  deletePasskey,
  isPasskeySupported,
  listPasskeys,
  registerPasskey,
  type PasskeyItem,
} from '../lib/passkeyApi';
import type { AiQuotaInfo, AppSettings, Idea, ThemePreference } from '../types/idea';
import { PWAInstallButton } from './PWAInstallButton';
import { AVATAR_TONE_OPTIONS, UserAvatar } from './UserAvatar';

interface SettingsAndPrivacyProps {
  settings: AppSettings;
  ideas: Idea[];
  userEmail: string | null;
  avatarUrl?: string | null;
  aiQuota: AiQuotaInfo | null;
  isOnline: boolean;
  pendingSyncCount: number;
  onFlushSync: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
  onUpdateSettings: (next: AppSettings) => void;
  onImportJson: (rawItems: unknown[]) => Promise<number>;
  onRestoreSeeds: () => Promise<void>;
  onOpenGuide: () => void;
}

export const SettingsAndPrivacy: React.FC<SettingsAndPrivacyProps> = ({
  settings,
  ideas,
  userEmail,
  avatarUrl,
  aiQuota,
  isOnline,
  pendingSyncCount,
  onFlushSync,
  onSignOut,
  onDeleteAccount,
  onUpdateSettings,
  onImportJson,
  onRestoreSeeds,
  onOpenGuide,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [confirmSeedRestore, setConfirmSeedRestore] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [isPasskeyOpen, setIsPasskeyOpen] = useState(false);
  const [isPasskeyBusy, setIsPasskeyBusy] = useState(false);
  const [passkeyNotice, setPasskeyNotice] = useState<string | null>(null);
  const passkeySupported = isPasskeySupported();
  const hasPendingSync = pendingSyncCount > 0;

  useEffect(() => {
    if (!passkeySupported) return;
    void listPasskeys().then(setPasskeys);
  }, [passkeySupported]);

  useEffect(() => {
    if (confirmSignOut && isOnline && !hasPendingSync) {
      setConfirmSignOut(false);
    }
  }, [confirmSignOut, hasPendingSync, isOnline]);

  const handleRequestSignOut = () => {
    if (!isOnline || hasPendingSync) {
      setConfirmSignOut(true);
      return;
    }
    void onSignOut();
  };

  const handleSyncNow = async () => {
    if (isSyncing || !isOnline) return;
    setIsSyncing(true);
    try {
      await onFlushSync();
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (isDeletingAccount) return;
    if (deleteConfirmText.trim().toUpperCase() !== 'HAPUS') {
      setDeleteAccountError('Ketik HAPUS untuk mengonfirmasi.');
      return;
    }
    setIsDeletingAccount(true);
    setDeleteAccountError(null);
    try {
      await onDeleteAccount();
    } catch (err: unknown) {
      setDeleteAccountError(
        err instanceof Error ? err.message : 'Gagal menghapus akun. Silakan coba lagi.'
      );
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleRegisterPasskey = async () => {
    if (isPasskeyBusy) return;
    setIsPasskeyBusy(true);
    setPasskeyNotice(null);
    try {
      const label = navigator.userAgent.includes('Android')
        ? 'Android (Sidik Jari)'
        : navigator.userAgent.includes('iPhone') || navigator.userAgent.includes('iPad')
          ? 'iPhone / iPad'
          : 'Perangkat ini';
      await registerPasskey(label);
      const updated = await listPasskeys();
      setPasskeys(updated);
      setIsPasskeyOpen(true);
      setPasskeyNotice('Perangkat berhasil didaftarkan.');
    } catch (err: unknown) {
      setPasskeyNotice(err instanceof Error ? err.message : 'Gagal mendaftarkan perangkat.');
    } finally {
      setIsPasskeyBusy(false);
    }
  };

  const handleDeletePasskey = async (id: string) => {
    if (isPasskeyBusy) return;
    setIsPasskeyBusy(true);
    const ok = await deletePasskey(id);
    if (ok) {
      setPasskeys((prev) => prev.filter((item) => item.id !== id));
      setPasskeyNotice('Passkey dihapus.');
    }
    setIsPasskeyBusy(false);
  };

  const handleExport = () => {
    const payload = {
      app: 'Amanlintas',
      exportedAt: new Date().toISOString(),
      count: ideas.length,
      ideas,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `amanlintas-cadangan-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setBackupNotice(`Berhasil mengekspor ${ideas.length} catatan.`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { ideas?: unknown[] } | unknown[];
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.ideas)
          ? parsed.ideas
          : null;
      if (!list) {
        setBackupNotice('Format berkas tidak dikenali.');
        return;
      }
      const imported = await onImportJson(list);
      setBackupNotice(`Berhasil memulihkan ${imported} catatan ke perangkat ini.`);
    } catch {
      setBackupNotice('Gagal membaca berkas cadangan.');
    } finally {
      e.target.value = '';
    }
  };

  const themeOptions: { value: ThemePreference; label: string; icon: React.ReactNode }[] = [
    { value: 'light', label: 'Terang', icon: <Sun className="w-3.5 h-3.5" /> },
    { value: 'dark', label: 'Gelap', icon: <Moon className="w-3.5 h-3.5" /> },
    { value: 'system', label: 'Sistem', icon: <Monitor className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-4 max-w-2xl">
      {/* Card 1: Account & Passkey */}
      <section className="rounded-card bg-surface border border-line divide-y divide-line overflow-hidden">
        {/* Profile Row */}
        <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              email={userEmail}
              avatarUrl={avatarUrl}
              tone={settings.avatarTone ?? 'indigo'}
              size="md"
            />
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold text-ink truncate">
                {userEmail ?? 'Akun Amanlintas'}
              </p>
              {aiQuota && (
                <p className="text-xs text-ink-muted font-mono">
                  {aiQuota.plan === 'pro' ? 'Pro' : 'Gratis'} · {aiQuota.used}/{aiQuota.limit} ringkasan AI
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleRequestSignOut}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-pill border border-line-strong text-xs font-medium text-ink hover:bg-subtle transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Keluar</span>
          </button>
        </div>

        {confirmSignOut && (
          <div className="px-4 sm:px-5 py-3.5 bg-danger-bg/50 space-y-2.5">
            <div className="flex items-start gap-2 text-xs leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
              <p className="text-ink-soft">
                {hasPendingSync
                  ? `Ada ${pendingSyncCount} perubahan yang belum tersinkron. Jika keluar sekarang, salinan lokal di perangkat ini akan dihapus dan perubahan tersebut bisa hilang.`
                  : 'Anda sedang offline. Salinan lokal di perangkat ini akan dihapus dan baru bisa diakses lagi setelah masuk saat online.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isOnline && hasPendingSync && (
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void handleSyncNow()}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-pill bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold disabled:opacity-45 cursor-pointer"
                >
                  {isSyncing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Sinkronkan dulu</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-pill bg-danger text-danger-fg text-xs font-semibold hover:opacity-90 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Tetap keluar</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmSignOut(false)}
                className="min-h-[34px] px-3 rounded-pill border border-line-strong bg-surface text-xs font-medium text-ink-soft hover:bg-subtle cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {/* Avatar Tone Row */}
        {!avatarUrl && (
          <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
            <span className="text-sm text-ink-soft">Warna avatar</span>
            <div className="flex items-center gap-2" role="radiogroup" aria-label="Pilih warna avatar">
              {AVATAR_TONE_OPTIONS.map((opt) => {
                const selected = (settings.avatarTone ?? 'indigo') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={opt.label}
                    title={opt.label}
                    onClick={() => onUpdateSettings({ ...settings, avatarTone: opt.id })}
                    className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${opt.className} ${
                      selected
                        ? 'ring-2 ring-brand ring-offset-2 ring-offset-surface scale-110'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* Passkey Collapsible Row */}
        {passkeySupported && (
          <div className="px-4 sm:px-5 py-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setIsPasskeyOpen((v) => !v)}
                className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
                aria-expanded={isPasskeyOpen}
              >
                <Fingerprint className="w-4 h-4 text-brand-text shrink-0" />
                <span className="text-sm text-ink truncate">
                  Sidik jari / Passkey
                </span>
                <span className="text-xs text-ink-muted font-mono shrink-0">
                  ({passkeys.length})
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-ink-muted transition-transform shrink-0 ${
                    isPasskeyOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                disabled={isPasskeyBusy}
                onClick={() => void handleRegisterPasskey()}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-pill bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold disabled:opacity-45 shrink-0 cursor-pointer"
              >
                {isPasskeyBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Tambah</span>
              </button>
            </div>

            {isPasskeyOpen && (
              <div className="space-y-2 pt-1">
                {passkeys.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    Belum ada perangkat terdaftar. Ketuk Tambah untuk masuk lebih cepat dengan sidik jari atau Face ID.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {passkeys.map((pk) => (
                      <li
                        key={pk.id}
                        className="flex items-center justify-between gap-3 rounded-xl bg-canvas/70 border border-line px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-ink truncate">
                            {pk.device_label || 'Perangkat terdaftar'}
                          </p>
                          <p className="text-[11px] text-ink-muted font-mono">
                            {new Date(pk.created_at).toLocaleDateString('id-ID')}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isPasskeyBusy}
                          onClick={() => void handleDeletePasskey(pk.id)}
                          aria-label="Hapus passkey"
                          className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-danger hover:bg-danger-bg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {passkeyNotice && (
              <p className="text-xs font-medium text-brand-text">{passkeyNotice}</p>
            )}
          </div>
        )}
      </section>

      {/* Card 2: Preferences (Theme + Location) */}
      <section className="rounded-card bg-surface border border-line divide-y divide-line overflow-hidden">
        <div className="p-4 sm:p-5 space-y-2.5">
          <h2 className="font-display text-xs font-bold tracking-wider uppercase text-ink-muted">
            Preferensi
          </h2>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-subtle">
            {themeOptions.map((opt) => {
              const active = settings.theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, theme: opt.value })}
                  className={`flex items-center justify-center gap-1.5 min-h-[38px] px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink">Catat lokasi otomatis</p>
            <p className="text-xs text-ink-muted">Simpan lokasi saat ide dicatat.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Catat lokasi otomatis"
            aria-checked={settings.gpsEnabled}
            onClick={() => onUpdateSettings({ ...settings, gpsEnabled: !settings.gpsEnabled })}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              settings.gpsEnabled ? 'bg-brand' : 'bg-line-strong'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full shadow transition-transform ${
                settings.gpsEnabled ? 'translate-x-5 bg-brand-fg' : 'translate-x-0 bg-surface'
              }`}
            />
          </button>
        </div>

        {settings.gpsEnabled && (
          <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">Nama tempat otomatis</p>
              <p className="text-xs text-ink-muted">Ubah koordinat ke nama tempat saat online.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Nama tempat otomatis"
              aria-checked={settings.reverseGeocodeEnabled}
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  reverseGeocodeEnabled: !settings.reverseGeocodeEnabled,
                })
              }
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                settings.reverseGeocodeEnabled ? 'bg-brand' : 'bg-line-strong'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full shadow transition-transform ${
                  settings.reverseGeocodeEnabled ? 'translate-x-5 bg-brand-fg' : 'translate-x-0 bg-surface'
                }`}
              />
            </button>
          </div>
        )}
      </section>

      {/* Card 3: Data & App */}
      <section className="rounded-card bg-surface border border-line p-4 sm:p-5 space-y-3.5">
        <div className="space-y-1">
          <h2 className="font-display text-xs font-bold tracking-wider uppercase text-ink-muted">
            Data & Aplikasi
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            Tersimpan lokal untuk akses offline dan tersinkron ke akun Anda.
          </p>
          <p
            className={`text-xs leading-relaxed ${
              hasPendingSync ? 'text-warning font-medium' : 'text-ink-muted'
            }`}
            role="status"
            aria-live="polite"
          >
            {!isOnline
              ? hasPendingSync
                ? `Offline — ${pendingSyncCount} perubahan menunggu sinkron otomatis saat online.`
                : 'Offline — perubahan akan disinkronkan otomatis saat online.'
              : hasPendingSync
                ? `${pendingSyncCount} perubahan menunggu sinkron.`
                : 'Semua perubahan sudah tersinkron.'}
          </p>
          {isOnline && hasPendingSync && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void handleSyncNow()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-pill bg-tint text-accent-text text-xs font-medium hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
            >
              {isSyncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{isSyncing ? 'Menyinkronkan…' : 'Sinkronkan sekarang'}</span>
            </button>
          )}
        </div>

        <PWAInstallButton variant="card" />

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-pill bg-subtle text-xs font-medium text-ink hover:bg-line transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Ekspor ({ideas.length})</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-pill border border-line-strong text-xs font-medium text-ink hover:bg-subtle transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Impor JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
        </div>

        {confirmSeedRestore ? (
          <div className="rounded-xl border border-line-strong bg-subtle/60 p-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-ink-soft">
              Muat 9 catatan contoh?
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setConfirmSeedRestore(false)}
                className="min-h-[34px] px-3 rounded-pill bg-surface border border-line text-xs font-medium text-ink-soft cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSeedRestore(false);
                  void onRestoreSeeds();
                }}
                className="min-h-[34px] px-3 rounded-pill bg-brand text-brand-fg text-xs font-semibold hover:bg-brand-hover cursor-pointer"
              >
                Ya, muat
              </button>
            </div>
          </div>
        ) : (
          <div className="pt-0.5 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => setConfirmSeedRestore(true)}
              className="text-xs text-ink-muted hover:text-brand-text hover:underline cursor-pointer py-1"
            >
              Muat catatan contoh
            </button>
            <span aria-hidden="true" className="text-xs text-line-strong">·</span>
            <button
              type="button"
              onClick={onOpenGuide}
              className="text-xs text-ink-muted hover:text-brand-text hover:underline cursor-pointer py-1"
            >
              Lihat panduan singkat
            </button>
          </div>
        )}

        {backupNotice && (
          <p className="text-xs font-medium text-brand-text">{backupNotice}</p>
        )}
      </section>

      {/* Card 4: Privacy & Third Parties */}
      <section className="rounded-card bg-surface border border-line p-4 sm:p-5 space-y-3">
        <div className="space-y-1">
          <h2 className="font-display text-xs font-bold tracking-wider uppercase text-ink-muted">
            Privasi & Pihak Ketiga
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            Layanan yang memproses data Anda dan kapan datanya dikirim.
          </p>
        </div>
        <ul className="space-y-2.5 text-xs leading-relaxed text-ink-soft">
          <li className="flex items-start gap-2.5">
            <Cloud className="w-4 h-4 text-brand-text shrink-0 mt-0.5" />
            <span>
              <strong className="text-ink">Supabase</strong> — menyimpan akun, ide, pengaturan,
              dan kredensial passkey Anda.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-brand-text shrink-0 mt-0.5" />
            <span>
              <strong className="text-ink">Google Gemini</strong> — hanya saat Anda menekan
              “Rangkum AI”; teks ide beserta cabangnya dikirim untuk dibuatkan ringkasan.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-brand-text shrink-0 mt-0.5" />
            <span>
              <strong className="text-ink">OpenStreetMap Nominatim / Layanan Geokode</strong> —
              hanya jika opsi lokasi aktif; koordinat dikirim untuk diubah menjadi nama tempat.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Mic className="w-4 h-4 text-brand-text shrink-0 mt-0.5" />
            <span>
              <strong className="text-ink">Pengenalan Suara (Web Speech API)</strong> — hanya saat
              Anda mengetuk mikrofon; audio diproses oleh layanan suara bawaan peramban/sistem
              operasi untuk diubah menjadi teks.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Type className="w-4 h-4 text-brand-text shrink-0 mt-0.5" />
            <span>
              <strong className="text-ink">Google Fonts</strong> — memuat font antarmuka (Inter,
              Space Grotesk, JetBrains Mono) dan di-cache di perangkat setelah kunjungan pertama.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Fingerprint className="w-4 h-4 text-brand-text shrink-0 mt-0.5" />
            <span>
              <strong className="text-ink">Passkey / WebAuthn</strong> — data biometrik tetap di
              perangkat Anda; server hanya menyimpan kunci publik.
            </span>
          </li>
        </ul>
        <p className="text-xs text-ink-muted leading-relaxed border-t border-line pt-3">
          Tidak ada iklan, tidak ada pelacak pihak ketiga. Anda dapat mengekspor atau menghapus
          data kapan saja.
        </p>
      </section>

      {/* Danger Zone: Delete Account */}
      <section className="rounded-card bg-surface border border-danger/30 p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="font-display text-xs font-bold tracking-wider uppercase text-danger">
              Hapus Akun
            </h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              Seluruh ide, pengaturan, dan passkey akan dihapus permanen dari server. Tindakan
              ini tidak dapat dibatalkan.
            </p>
          </div>
        </div>

        {!confirmDeleteOpen ? (
          <button
            type="button"
            onClick={() => {
              setConfirmDeleteOpen(true);
              setDeleteConfirmText('');
              setDeleteAccountError(null);
            }}
            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-pill border border-danger text-danger text-xs font-semibold hover:bg-danger-bg transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>Hapus akun permanen</span>
          </button>
        ) : (
          <div className="space-y-2.5">
            <label htmlFor="delete-account-confirm" className="block text-xs text-ink-soft">
              Ketik <strong className="text-danger">HAPUS</strong> untuk mengonfirmasi.
            </label>
            <input
              id="delete-account-confirm"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-line-strong bg-canvas px-3 text-sm text-ink focus:outline-none focus:border-danger"
              placeholder="HAPUS"
            />
            {deleteAccountError && (
              <p role="alert" className="text-xs font-medium text-danger">
                {deleteAccountError}
              </p>
            )}
            {!isOnline && (
              <p className="text-xs text-ink-muted">
                Anda sedang offline. Sambungkan internet untuk menghapus akun.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={
                  isDeletingAccount ||
                  !isOnline ||
                  deleteConfirmText.trim().toUpperCase() !== 'HAPUS'
                }
                onClick={() => void handleDeleteAccount()}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-pill bg-danger text-danger-fg text-xs font-semibold hover:opacity-90 disabled:opacity-45 cursor-pointer"
              >
                {isDeletingAccount ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{isDeletingAccount ? 'Menghapus…' : 'Ya, hapus akun'}</span>
              </button>
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setDeleteConfirmText('');
                  setDeleteAccountError(null);
                }}
                className="min-h-[34px] px-3 rounded-pill border border-line-strong bg-surface text-xs font-medium text-ink-soft hover:bg-subtle disabled:opacity-45 cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Subtle Privacy Note */}
      <div className="px-1 pt-1 flex items-start gap-2.5 text-xs text-ink-muted leading-relaxed">
        <ShieldCheck className="w-4 h-4 text-brand-text shrink-0 mt-0.5" />
        <span>
          Catatan Anda milik Anda sepenuhnya—privat per akun, tanpa iklan, tanpa pelacakan, dan dapat diekspor atau dihapus kapan saja.
        </span>
      </div>
    </div>
  );
};
