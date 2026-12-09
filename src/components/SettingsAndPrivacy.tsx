import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  ShieldCheck,
  Sun,
  Moon,
  Monitor,
  MapPin,
  LogOut,
  Fingerprint,
  Trash2,
  Loader2,
} from 'lucide-react';
import {
  deletePasskey,
  isPasskeySupported,
  listPasskeys,
  registerPasskey,
  type PasskeyItem,
} from '../lib/passkeyApi';
import type { AiQuotaInfo, AppSettings, Idea, ThemePreference } from '../types/idea';
import { BrandMark, BrandWordmark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';
import { AVATAR_TONE_OPTIONS, UserAvatar } from './UserAvatar';

interface SettingsAndPrivacyProps {
  settings: AppSettings;
  ideas: Idea[];
  userEmail: string | null;
  avatarUrl?: string | null;
  aiQuota: AiQuotaInfo | null;
  onSignOut: () => Promise<void>;
  onUpdateSettings: (next: AppSettings) => void;
  onImportJson: (rawItems: unknown[]) => Promise<number>;
  onRestoreSeeds: () => Promise<void>;
}

export const SettingsAndPrivacy: React.FC<SettingsAndPrivacyProps> = ({
  settings,
  ideas,
  userEmail,
  avatarUrl,
  aiQuota,
  onSignOut,
  onUpdateSettings,
  onImportJson,
  onRestoreSeeds,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [confirmSeedRestore, setConfirmSeedRestore] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [isPasskeyBusy, setIsPasskeyBusy] = useState(false);
  const [passkeyNotice, setPasskeyNotice] = useState<string | null>(null);
  const passkeySupported = isPasskeySupported();

  useEffect(() => {
    if (!passkeySupported) return;
    void listPasskeys().then(setPasskeys);
  }, [passkeySupported]);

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
      setPasskeyNotice('Sidik jari / Passkey berhasil didaftarkan untuk perangkat ini.');
    } catch (err: unknown) {
      setPasskeyNotice(err instanceof Error ? err.message : 'Gagal mendaftarkan sidik jari.');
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
    { value: 'light', label: 'Terang', icon: <Sun className="w-4 h-4" /> },
    { value: 'dark', label: 'Gelap', icon: <Moon className="w-4 h-4" /> },
    { value: 'system', label: 'Sistem', icon: <Monitor className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Account & AI Quota */}
      <section className="rounded-2xl bg-surface border border-line p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              email={userEmail}
              avatarUrl={avatarUrl}
              tone={settings.avatarTone ?? 'indigo'}
              size="md"
            />
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-ink">Akun</h2>
                {aiQuota && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-pill text-[11px] font-semibold bg-tint text-accent-text border border-line">
                    {aiQuota.plan === 'pro' ? 'Paket Pro' : 'Paket Gratis'}
                  </span>
                )}
              </div>
              <p className="text-[13px] leading-[18px] text-ink-muted truncate">
                {userEmail ?? 'Terhubung dengan Supabase Auth'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-pill border border-line-strong text-sm font-medium text-ink hover:bg-subtle transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Keluar</span>
          </button>
        </div>

        {!avatarUrl && (
          <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13px] leading-[18px] text-ink-soft">Warna avatar inisial</span>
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
                    className={`w-7 h-7 rounded-full border transition-transform cursor-pointer ${opt.className} ${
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

        {aiQuota && (
          <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2 text-[13px] leading-[18px]">
            <span className="text-ink-soft">Pemakaian ringkasan AI bulan ini</span>
            <span className="font-mono font-medium text-ink">
              {aiQuota.used} / {aiQuota.limit}
            </span>
          </div>
        )}

        {passkeySupported && (
          <div className="pt-3 border-t border-line space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-medium text-ink flex items-center gap-2">
                  <Fingerprint className="w-4 h-4 text-brand-text shrink-0" />
                  <span>Login Sidik Jari / Passkey</span>
                </h3>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Masuk lebih cepat di HP atau laptop tanpa mengetik kata sandi.
                </p>
              </div>
              <button
                type="button"
                disabled={isPasskeyBusy}
                onClick={() => void handleRegisterPasskey()}
                className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-pill bg-accent hover:bg-accent-hover text-accent-fg text-xs font-semibold disabled:opacity-45 cursor-pointer"
              >
                {isPasskeyBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Fingerprint className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Daftarkan Perangkat</span>
              </button>
            </div>

            {passkeys.length > 0 && (
              <ul className="space-y-2">
                {passkeys.map((pk) => (
                  <li
                    key={pk.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-canvas/70 border border-line px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">
                        {pk.device_label || 'Perangkat terdaftar'}
                      </p>
                      <p className="text-[11px] text-ink-muted font-mono">
                        Ditambahkan {new Date(pk.created_at).toLocaleDateString('id-ID')}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isPasskeyBusy}
                      onClick={() => void handleDeletePasskey(pk.id)}
                      aria-label="Hapus passkey"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-danger hover:bg-danger-bg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {passkeyNotice && (
              <p className="text-xs font-medium text-brand-text">{passkeyNotice}</p>
            )}
          </div>
        )}
      </section>

      {/* Appearance */}
      <section className="rounded-2xl bg-surface border border-line p-5 space-y-3">
        <h2 className="font-display text-base font-bold text-ink">
          Tampilan
        </h2>
        <p className="text-sm text-ink-soft">
          Pilih mode gelap agar nyaman mencatat ide di malam hari.
        </p>
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-subtle">
          {themeOptions.map((opt) => {
            const active = settings.theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateSettings({ ...settings, theme: opt.value })}
                className={`flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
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
      </section>

      {/* Location Privacy */}
      <section className="rounded-2xl bg-surface border border-line p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-ink flex items-center gap-2">
              <MapPin className="w-4 h-4 text-brand-text" />
              <span>Catat lokasi otomatis</span>
            </h2>
            <p className="text-sm text-ink-soft leading-relaxed">
              Amanlintas mencatat lokasi saat Anda menyimpan ide, supaya Anda ingat di mana ide itu muncul. Anda bisa mematikannya kapan saja di Pengaturan.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.gpsEnabled}
            onClick={() => onUpdateSettings({ ...settings, gpsEnabled: !settings.gpsEnabled })}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors mt-1 ${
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
          <div className="pt-3 border-t border-line flex items-start justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-medium text-ink">
                Terjemahkan koordinat ke nama tempat
              </h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                Berjalan di latar belakang setelah ide tersimpan saat koneksi tersedia.
              </p>
            </div>
            <button
              type="button"
              role="switch"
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

      {/* Install & Data Portability */}
      <section className="rounded-2xl bg-surface border border-line p-5 space-y-4">
        <h2 className="font-display text-base font-bold text-ink">
          Aplikasi & Cadangan Data
        </h2>
        <p className="text-sm text-ink-soft leading-relaxed">
          Catatan Anda tersimpan di perangkat ini agar tetap dapat diakses saat offline, sekaligus tersinkron ke akun Anda saat terhubung. Ekspor cadangan JSON kapan saja untuk memindahkan data.
        </p>

        <PWAInstallButton variant="card" />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-pill bg-subtle text-sm font-medium text-ink hover:bg-line transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor JSON ({ideas.length})</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-pill border border-line-strong text-sm font-medium text-ink hover:bg-subtle transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Impor Cadangan</span>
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
              Muat ulang 9 catatan contoh? Catatan contoh lama akan diperbarui.
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setConfirmSeedRestore(false)}
                className="min-h-[36px] px-3 rounded-lg bg-surface border border-line text-xs font-medium text-ink-soft cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSeedRestore(false);
                  void onRestoreSeeds();
                }}
                className="min-h-[36px] px-3 rounded-lg bg-brand text-brand-fg text-xs font-semibold hover:bg-brand-hover cursor-pointer"
              >
                Ya, muat contoh
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmSeedRestore(true)}
            className="inline-flex items-center justify-center w-full min-h-[44px] px-4 rounded-pill border border-line-strong text-sm font-medium text-ink-soft hover:bg-subtle transition-colors cursor-pointer"
          >
            Muat catatan contoh
          </button>
        )}

        {backupNotice && (
          <p className="text-xs font-medium text-brand-text">{backupNotice}</p>
        )}
      </section>

      {/* Brand Narrative & Privacy Pledge */}
      <section className="rounded-2xl bg-surface border border-line p-5 space-y-3">
        <div className="flex items-center gap-3">
          <BrandMark className="w-10 h-10 shrink-0" />
          <div>
            <h2 className="text-lg">
              <BrandWordmark className="text-lg" />
            </h2>
            <p className="text-[13px] leading-[18px] text-ink-muted">
              Setiap ide layak diselamatkan. · Bagian dari ekosistem Aman.
            </p>
          </div>
        </div>
        <p className="text-sm text-ink-soft leading-relaxed">
          Ide tidak datang saat kita siap. Ia muncul di perjalanan, di antrean, atau tepat sebelum tidur. Amanlintas dibuat sebagai ruang tenang dan aman untuk menangkap percikan itu secepat ia terlintas, lalu menumbuhkannya menjadi pohon gagasan.
        </p>
        <div className="pt-2 flex items-start gap-2.5 text-xs text-ink-muted leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-brand-text shrink-0 mt-0.5" />
          <span>
            Catatan Anda milik Anda sepenuhnya—tersimpan lokal di perangkat dan disinkronkan secara privat ke akun Anda (dilindungi kontrol akses per pengguna), tanpa iklan, tanpa pelacakan, serta dapat diekspor atau dihapus kapan saja.
          </span>
        </div>
      </section>
    </div>
  );
};
