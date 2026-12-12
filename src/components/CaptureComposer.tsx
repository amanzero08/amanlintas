import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, MapPin, ArrowUp } from 'lucide-react';
import type { GeoStatus } from '../hooks/useGeolocation';
import { useSpeechCapture } from '../hooks/useSpeechCapture';
import type { IdeaSource } from '../types/idea';

interface CaptureComposerProps {
  placeholder?: string;
  submitLabel?: string;
  gpsEnabled: boolean;
  geoStatus: GeoStatus;
  onWarmLocation: (force?: boolean) => void;
  onSave: (payload: {
    content: string;
    source: IdeaSource;
    includeLocation?: boolean;
  }) => Promise<void> | void;
  autoFocus?: boolean;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  compact?: boolean;
  variant?: 'card' | 'pill';
  onFocusChange?: (focused: boolean) => void;
}

export const CaptureComposer: React.FC<CaptureComposerProps> = ({
  placeholder = 'Catat yang terlintas',
  submitLabel = 'Simpan',
  gpsEnabled,
  geoStatus,
  onWarmLocation,
  onSave,
  autoFocus = false,
  inputRef: externalRef,
  compact = false,
  variant = 'card',
  onFocusChange,
}) => {
  const [text, setText] = useState('');
  const [usedVoice, setUsedVoice] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showMicNotice, setShowMicNotice] = useState(false);
  const [attachLocation, setAttachLocation] = useState(gpsEnabled);
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = externalRef ?? internalRef;

  useEffect(() => {
    setAttachLocation(gpsEnabled);
  }, [gpsEnabled]);

  const appendFinalVoice = useCallback((chunk: string) => {
    setText((prev) => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed} ${chunk}` : chunk;
    });
    setUsedVoice(true);
  }, []);

  const { isSupported, isListening, interimText, error, clearError, start, stop } =
    useSpeechCapture(appendFinalVoice);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text, interimText, textareaRef]);

  useEffect(() => {
    if (autoFocus && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [autoFocus, textareaRef]);

  const combinedText = interimText
    ? text.trimEnd()
      ? `${text.trimEnd()} ${interimText}`
      : interimText
    : text;

  const canSubmit = combinedText.trim().length > 0 && !isSaving;

  const handleToggleVoice = () => {
    if (attachLocation) {
      onWarmLocation(true);
    }
    clearError();
    if (isListening) {
      stop();
      return;
    }
    setShowMicNotice(true);
    start();
  };

  const handleToggleNoteLocation = () => {
    setAttachLocation((prev) => {
      const next = !prev;
      if (next) {
        onWarmLocation(true);
      }
      return next;
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const finalContent = combinedText.trim();
    if (!finalContent || isSaving) return;

    if (isListening) {
      stop();
    }

    setIsSaving(true);
    try {
      await onSave({
        content: finalContent,
        source: usedVoice ? 'voice' : 'text',
        includeLocation: attachLocation,
      });
      setText('');
      setUsedVoice(false);
      setShowMicNotice(false);
      setAttachLocation(gpsEnabled);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const locationSummary = !attachLocation
    ? 'Tanpa lokasi'
    : geoStatus === 'ready'
      ? 'Sertakan lokasi'
      : geoStatus === 'capturing'
        ? 'Mendeteksi lokasi…'
        : geoStatus === 'denied'
          ? 'Izin lokasi ditolak'
          : 'Sertakan lokasi';

  if (variant === 'pill') {
    return (
      <form
        onSubmit={handleSubmit}
        className="rounded-pill bg-surface border border-line-strong focus-within:border-brand px-4 py-2 transition-colors shadow-sm"
      >
        {(isListening || error) && (
          <div className="pb-2 mb-1.5 border-b border-line space-y-1">
            {isListening && (
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-medium text-ink">
                  <span className="h-2 w-2 rounded-full bg-accent animate-pulse" />
                  <span>Mendengarkan… ketuk untuk berhenti</span>
                </div>
                {interimText && (
                  <p className="text-xs italic text-ink-muted leading-relaxed pl-4">
                    {interimText}
                  </p>
                )}
              </div>
            )}
            {error === 'not-allowed' && (
              <p className="text-xs text-danger leading-relaxed">
                Izin mikrofon belum diberikan.
              </p>
            )}
            {error === 'unsupported' && (
              <p className="text-xs text-ink-muted leading-relaxed">
                Peramban ini belum mendukung suara-ke-teks langsung.
              </p>
            )}
            {error === 'no-speech' && (
              <p className="text-xs text-ink-muted">
                Suara belum terdengar jelas. Ketuk ikon mikrofon untuk mengulang.
              </p>
            )}
          </div>
        )}

        <div className="flex items-end gap-2">
          <label htmlFor={compact ? 'child-idea-input' : 'main-idea-input'} className="sr-only">
            {placeholder}
          </label>
          <textarea
            id={compact ? 'child-idea-input' : 'main-idea-input'}
            ref={textareaRef}
            rows={1}
            value={text}
            onFocus={() => {
              if (attachLocation) {
                onWarmLocation(true);
              }
              onFocusChange?.(true);
            }}
            onBlur={() => {
              window.setTimeout(() => onFocusChange?.(false), 150);
            }}
            onChange={(e) => {
              setText(e.target.value);
              if (!e.target.value.trim()) {
                setUsedVoice(false);
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="flex-1 resize-none bg-transparent py-2 text-base leading-6 text-ink placeholder:text-ink-muted focus:outline-none max-h-[180px]"
          />

          <div className="flex items-center gap-1.5 shrink-0 pb-0.5">
            <button
              type="button"
              onClick={handleToggleNoteLocation}
              aria-pressed={attachLocation}
              aria-label={
                attachLocation
                  ? 'Lokasi aktif untuk catatan ini (ketuk untuk matikan)'
                  : 'Sertakan lokasi untuk catatan ini'
              }
              title={locationSummary}
              className={`h-10 w-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${attachLocation
                  ? 'bg-tint text-brand-text border border-brand/30'
                  : 'bg-subtle text-ink-muted hover:text-ink'
                }`}
            >
              <MapPin className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleToggleVoice}
              aria-pressed={isListening}
              aria-label={isListening ? 'Berhenti merekam' : 'Rekam suara'}
              title={isListening ? 'Berhenti' : 'Suara'}
              className={`h-10 w-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${isListening
                  ? 'bg-danger text-danger-fg hover:opacity-90'
                  : isSupported
                    ? 'bg-accent hover:bg-accent-hover text-accent-fg'
                    : 'bg-subtle text-ink-muted'
                }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              type="submit"
              disabled={!canSubmit}
              aria-label={submitLabel}
              title={submitLabel}
              className="h-10 w-10 rounded-full bg-brand hover:bg-brand-hover text-brand-fg flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-all cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
        </div>
      </form>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-card bg-surface border border-line focus-within:border-brand transition-colors ${compact ? 'p-4' : 'p-4 sm:p-5'
        }`}
    >
      <label htmlFor={compact ? 'child-idea-input' : 'main-idea-input'} className="sr-only">
        {placeholder}
      </label>
      <textarea
        id={compact ? 'child-idea-input' : 'main-idea-input'}
        ref={textareaRef}
        rows={compact ? 2 : 3}
        value={text}
        onFocus={() => {
          if (attachLocation) {
            onWarmLocation(true);
          }
        }}
        onChange={(e) => {
          setText(e.target.value);
          if (!e.target.value.trim()) {
            setUsedVoice(false);
          }
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="w-full resize-none rounded-xl bg-canvas/70 px-3.5 py-3 text-base leading-6 text-ink placeholder:text-ink-muted focus:outline-none"
      />

      {isListening && (
        <div className="mt-2 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-ink">
            <span className="h-2 w-2 rounded-full bg-accent animate-pulse" />
            <span>Mendengarkan… ketuk untuk berhenti</span>
          </div>
          {interimText && (
            <p className="text-xs italic text-ink-muted leading-relaxed pl-4">
              {interimText}
            </p>
          )}
        </div>
      )}

      {error === 'not-allowed' && (
        <p className="mt-2 text-xs text-danger leading-relaxed">
          Izin mikrofon belum diberikan. Amanlintas memakai mikrofon agar Anda bisa mencatat ide dengan suara. Rekaman hanya dipakai untuk diubah menjadi teks.
        </p>
      )}

      {error === 'unsupported' && (
        <p className="mt-2 text-xs text-ink-muted leading-relaxed">
          Peramban ini belum mendukung suara-ke-teks langsung. Anda tetap bisa mengetik ide secepatnya di sini.
        </p>
      )}

      {error === 'no-speech' && (
        <p className="mt-2 text-xs text-ink-muted">
          Suara belum terdengar jelas. Ketuk tombol suara lagi untuk mencoba ulang.
        </p>
      )}

      {showMicNotice && !error && !isListening && isSupported && (
        <p className="mt-2 text-xs text-ink-muted leading-relaxed">
          Amanlintas memakai mikrofon agar Anda bisa mencatat ide dengan suara. Rekaman hanya dipakai untuk diubah menjadi teks.
        </p>
      )}

      <div className="mt-3 pt-3 border-t border-line flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleToggleNoteLocation}
          aria-pressed={attachLocation}
          className={`inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-pill text-[13px] leading-[18px] transition-colors cursor-pointer ${attachLocation
              ? 'bg-tint text-brand-text font-medium'
              : 'text-ink-muted hover:bg-subtle hover:text-ink'
            }`}
        >
          <MapPin className="w-3.5 h-3.5 shrink-0" />
          <span>{locationSummary}</span>
        </button>

        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={handleToggleVoice}
            aria-pressed={isListening}
            aria-label={isListening ? 'Mendengarkan… ketuk untuk berhenti' : 'Rekam suara'}
            className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-pill text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${isListening
                ? 'bg-danger text-danger-fg hover:opacity-90'
                : isSupported
                  ? 'bg-accent hover:bg-accent-hover text-accent-fg'
                  : 'bg-subtle text-ink-muted'
              }`}
          >
            {isListening ? (
              <MicOff className="w-4 h-4 shrink-0" />
            ) : (
              <Mic className="w-4 h-4 shrink-0" />
            )}
            <span>{isListening ? 'Berhenti' : 'Suara'}</span>
          </button>

          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-pill bg-brand hover:bg-brand-hover text-brand-fg text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span>{submitLabel}</span>
          </button>
        </div>
      </div>
    </form>
  );
};
