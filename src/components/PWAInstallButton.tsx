import React, { useCallback, useRef, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useModalAccessibility } from '../hooks/useModalAccessibility';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeIOSGuide = useCallback(() => setShowIOSGuide(false), []);
  useModalAccessibility(showIOSGuide, closeIOSGuide, dialogRef);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'header'
            ? 'inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-pill bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex items-center justify-center gap-2 w-full min-h-[44px] px-4 py-2.5 rounded-pill bg-brand hover:bg-brand-hover text-brand-fg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Pasang Aplikasi</span>
      </button>
    );
  }

  if (isIOS && variant === 'card') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-2 w-full min-h-[44px] px-4 py-2.5 rounded-pill border border-line-strong text-sm font-medium text-ink hover:bg-subtle transition-colors whitespace-nowrap cursor-pointer"
        >
          <Share className="w-4 h-4 shrink-0" />
          <span>Pasang di iOS</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-overlay backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeIOSGuide();
            }}
          >
            <div
              ref={dialogRef}
              tabIndex={-1}
              className="w-full max-w-sm rounded-card bg-surface border border-line-strong p-6 focus:outline-none"
            >
              <div className="flex items-start justify-between gap-4">
                <h3 id="ios-install-title" className="font-display text-base font-bold text-ink">
                  Pasang Amanlintas di iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-ink-muted hover:text-ink"
                  aria-label="Tutup panduan"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="mt-3 space-y-2.5 text-sm text-ink-soft leading-relaxed">
                <li>
                  1. Ketuk tombol <strong>Bagikan (Share)</strong> di bilah Safari.
                </li>
                <li>
                  2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-pill bg-brand hover:bg-brand-hover text-brand-fg text-sm font-semibold transition-colors cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
