import React, { useRef } from 'react';
import { Compass, Feather, Settings, X } from 'lucide-react';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import { BrandMark } from './BrandMark';

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
  onStartCapture: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  onClose,
  onStartCapture,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalAccessibility(open, onClose, dialogRef);

  if (!open) return null;

  const tips = [
    {
      icon: <Feather className="w-4 h-4 text-brand-text shrink-0" />,
      title: 'Catat seketika',
      desc: 'Ketik atau ketuk mikrofon di bar bawah. Lokasi tercatat otomatis bila diizinkan.',
    },
    {
      icon: <Compass className="w-4 h-4 text-brand-text shrink-0" />,
      title: 'Jelajah & utas ide',
      desc: 'Buka ide untuk menambah kelanjutan, geser (swipe) kiri/kanan antar-ide, atau rangkum dengan AI.',
    },
    {
      icon: <Settings className="w-4 h-4 text-brand-text shrink-0" />,
      title: 'Sidik jari & data aman',
      desc: 'Aktifkan login sidik jari (Passkey), atur tampilan, atau ekspor cadangan JSON kapan saja.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-overlay backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-md rounded-card bg-surface border border-line-strong p-5 sm:p-6 space-y-5 focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandMark className="w-9 h-9 shrink-0" />
            <div>
              <h2 id="onboarding-title" className="font-display text-base font-bold text-ink">
                Panduan singkat Amanlintas
              </h2>
              <p className="text-xs text-ink-muted">Setiap ide layak diselamatkan.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ul className="space-y-3.5">
          {tips.map((tip) => (
            <li key={tip.title} className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-tint flex items-center justify-center shrink-0 mt-0.5">
                {tip.icon}
              </div>
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-semibold text-ink">{tip.title}</p>
                <p className="text-xs text-ink-soft leading-relaxed">{tip.desc}</p>
              </div>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onStartCapture}
          className="w-full min-h-[44px] rounded-pill bg-brand hover:bg-brand-hover text-brand-fg text-sm font-semibold transition-colors cursor-pointer"
        >
          Mulai mencatat
        </button>
      </div>
    </div>
  );
};

