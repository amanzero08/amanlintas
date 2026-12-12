import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Pencil,
  Trash2,
  Check,
  X,
  RefreshCw,
  Loader2,
  CornerDownRight,
} from 'lucide-react';
import type { GeoStatus } from '../hooks/useGeolocation';
import {
  countAllDescendants,
  flattenDescendantTree,
  formatCapturedTime,
  formatCoords,
  formatFullDateTime,
  formatShortPlace,
  getAncestors,
} from '../lib/ideaTree';
import type { AiQuotaInfo, Idea, IdeaSource } from '../types/idea';
import { CaptureComposer } from './CaptureComposer';

interface IdeaNavInfo {
  index: number;
  total: number;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
}

interface IdeaDetailTreeProps {
  ideas: Idea[];
  selectedIdea: Idea;
  isOnline: boolean;
  aiQuota: AiQuotaInfo | null;
  gpsEnabled: boolean;
  geoStatus: GeoStatus;
  navInfo?: IdeaNavInfo;
  onWarmLocation: (force?: boolean) => void;
  onComposerFocusChange?: (focused: boolean) => void;
  onSelectIdea: (id: string) => void;
  onBack?: () => void;
  onAddChildIdea: (
    parentId: string,
    payload: { content: string; source: IdeaSource; includeLocation?: boolean }
  ) => Promise<void>;
  onUpdateContent: (id: string, content: string) => Promise<void>;
  onUpdatePlaceLabel: (id: string, placeLabel: string | null) => Promise<void>;
  onDeleteCascade: (id: string) => Promise<void>;
  onSummarizeIdea: (id: string) => Promise<void>;
  onClearSummary: (id: string) => Promise<void>;
}

interface ChildThoughtItemProps {
  child: Idea;
  depth: number;
  onSelectIdea: (id: string) => void;
  onUpdateContent: (id: string, content: string) => Promise<void>;
  onDeleteCascade: (id: string) => Promise<void>;
}

const ChildThoughtItem: React.FC<ChildThoughtItemProps> = ({
  child,
  depth,
  onSelectIdea,
  onUpdateContent,
  onDeleteCascade,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(child.content);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const shortPlace = formatShortPlace(child.placeLabel, child.lat, child.lng);

  const handleSave = async () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    await onUpdateContent(child.id, trimmed);
    setIsEditing(false);
  };

  return (
    <div
      className={`pt-3.5 border-t border-line space-y-2 ${
        depth > 1 ? 'border-l-2 border-l-line pl-3' : ''
      }`}
      style={depth > 1 ? { marginLeft: `${Math.min((depth - 1) * 14, 56)}px` } : undefined}
    >
      <span className="sr-only">Kedalaman {depth}</span>
      {/* Thin Time & Location Separator */}
      <div className="flex items-center justify-between gap-2 text-[12px] leading-[16px] text-ink-muted">
        <div
          className="flex items-center gap-1.5 min-w-0"
          title={formatFullDateTime(child.capturedAt)}
        >
          <span className="font-mono shrink-0">{formatCapturedTime(child.capturedAt)}</span>
          {shortPlace && (
            <>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="truncate">{shortPlace}</span>
            </>
          )}
        </div>

        {confirmDelete ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void onDeleteCascade(child.id)}
              className="px-2.5 py-1 rounded-pill bg-danger text-danger-fg text-[11px] font-semibold cursor-pointer"
            >
              Hapus
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-2.5 py-1 rounded-pill border border-line-strong text-[11px] text-ink-soft cursor-pointer"
            >
              Batal
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onSelectIdea(child.id)}
              aria-label="Buka cabang ini"
              title="Buka cabang"
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-brand-text hover:bg-subtle transition-colors cursor-pointer"
            >
              <CornerDownRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(child.content);
                setIsEditing((v) => !v);
              }}
              aria-label="Sunting pemikiran turunan"
              title="Sunting"
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Hapus pemikiran turunan"
              title="Hapus"
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-danger hover:bg-danger-bg transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {isEditing ? (
        <div className="space-y-2">
          <textarea
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full rounded-xl border border-line-strong bg-canvas p-3 text-[15px] leading-relaxed text-ink focus:outline-none focus:border-brand"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(child.content);
                setIsEditing(false);
              }}
              className="min-h-[36px] px-3.5 rounded-pill border border-line-strong text-xs font-medium text-ink-muted hover:bg-subtle cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              className="min-h-[36px] px-4 rounded-pill bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold cursor-pointer"
            >
              Simpan
            </button>
          </div>
        </div>
      ) : (
        <p className="text-[15px] sm:text-base leading-relaxed text-ink whitespace-pre-wrap break-words">
          {child.content}
        </p>
      )}
    </div>
  );
};

export const IdeaDetailTree: React.FC<IdeaDetailTreeProps> = ({
  ideas,
  selectedIdea,
  isOnline,
  aiQuota,
  gpsEnabled,
  geoStatus,
  navInfo,
  onWarmLocation,
  onComposerFocusChange,
  onSelectIdea,
  onBack,
  onAddChildIdea,
  onUpdateContent,
  onUpdatePlaceLabel,
  onDeleteCascade,
  onSummarizeIdea,
  onClearSummary,
}) => {
  const [isEditingContent, setIsEditingContent] = useState(false);
  const [draftContent, setDraftContent] = useState(selectedIdea.content);
  const [isEditingPlace, setIsEditingPlace] = useState(false);
  const [showLocationDetails, setShowLocationDetails] = useState(false);
  const [showSummaryDetails, setShowSummaryDetails] = useState(false);
  const [draftPlace, setDraftPlace] = useState(selectedIdea.placeLabel ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [isContinuationFocused, setIsContinuationFocused] = useState(false);
  const [slideDir, setSlideDir] = useState<-1 | 0 | 1>(0);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const ancestors = getAncestors(ideas, selectedIdea.id);
  const descendants = flattenDescendantTree(ideas, selectedIdea.id);
  const totalDescendants = countAllDescendants(ideas, selectedIdea.id);
  const isRootIdea = selectedIdea.parentId === null;

  React.useEffect(() => {
    setIsEditingContent(false);
    setDraftContent(selectedIdea.content);
    setIsEditingPlace(false);
    setShowLocationDetails(false);
    setShowSummaryDetails(false);
    setDraftPlace(selectedIdea.placeLabel ?? '');
    setConfirmDelete(false);
    setSummaryError(null);
  }, [selectedIdea.id, selectedIdea.content, selectedIdea.placeLabel]);

  const handleSaveContent = async () => {
    const trimmed = draftContent.trim();
    if (!trimmed) return;
    await onUpdateContent(selectedIdea.id, trimmed);
    setIsEditingContent(false);
  };

  const handleSavePlace = async () => {
    const trimmed = draftPlace.trim();
    await onUpdatePlaceLabel(selectedIdea.id, trimmed || null);
    setIsEditingPlace(false);
  };

  const handleTriggerSummary = async () => {
    if (!isOnline || isSummarizing) return;
    setIsSummarizing(true);
    setSummaryError(null);
    try {
      await onSummarizeIdea(selectedIdea.id);
      setShowSummaryDetails(true);
    } catch (err: unknown) {
      setSummaryError(
        err instanceof Error ? err.message : 'Gagal membuat ringkasan ide.'
      );
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isEditingContent || isEditingPlace || confirmDelete || !navInfo) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
    const touch = e.touches[0];
    if (!touch) return;
    // Ignore OS edge-swipe back gestures
    if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) return;
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || !navInfo) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const dt = Date.now() - start.time;

    if (dt < 650 && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) {
      if (dx < 0 && navInfo.onPrev) {
        setSlideDir(-1);
        navInfo.onPrev();
      } else if (dx > 0 && navInfo.onNext) {
        setSlideDir(1);
        navInfo.onNext();
      }
    }
  };

  return (
    <div
      className="min-h-[calc(100dvh-4.75rem)] lg:min-h-[calc(100dvh-6.5rem)] flex flex-col justify-between gap-4"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="space-y-3.5 sm:space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 -ml-2 rounded-xl text-sm font-medium text-brand-text hover:bg-subtle transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
          </button>
        )}

        <div className="flex items-center gap-2 ml-auto">
          {!isRootIdea && ancestors.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectIdea(ancestors[0].id)}
              className="text-xs font-semibold text-brand-text hover:underline cursor-pointer"
            >
              Ke ide utama →
            </button>
          )}

          {navInfo && navInfo.total > 1 && (
            <div className="inline-flex items-center gap-0.5 rounded-pill bg-surface border border-line px-1 py-0.5">
              <button
                type="button"
                disabled={!navInfo.onPrev}
                onClick={() => {
                  setSlideDir(-1);
                  navInfo.onPrev?.();
                }}
                aria-label="Ide sebelumnya"
                title="Sebelumnya (swipe kiri)"
                className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-full text-ink-soft hover:bg-subtle disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-[11px] font-mono text-ink-muted px-1">
                {navInfo.index + 1}/{navInfo.total}
              </span>
              <button
                type="button"
                disabled={!navInfo.onNext}
                onClick={() => {
                  setSlideDir(1);
                  navInfo.onNext?.();
                }}
                aria-label="Ide selanjutnya"
                title="Selanjutnya (swipe kanan)"
                className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-full text-ink-soft hover:bg-subtle disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Unified Thread Card (Parent + 1-Level Continuation Thoughts) */}
      <motion.article
        key={selectedIdea.id}
        initial={slideDir === 0 ? false : { opacity: 0.75, x: slideDir * 20 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="rounded-card bg-surface border border-line p-4 sm:p-5 space-y-4"
      >
        {/* Root / Focused Idea */}
        <div className="space-y-3">
          {isEditingContent ? (
            <div className="space-y-3">
              <textarea
                rows={4}
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                className="w-full rounded-xl border border-line-strong bg-canvas p-3 text-base leading-relaxed text-ink focus:outline-none focus:border-brand"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraftContent(selectedIdea.content);
                    setIsEditingContent(false);
                  }}
                  className="min-h-[40px] px-4 rounded-pill border border-line-strong text-xs font-medium text-ink-muted hover:bg-subtle cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveContent()}
                  className="min-h-[40px] px-4 rounded-pill bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold cursor-pointer"
                >
                  Simpan perubahan
                </button>
              </div>
            </div>
          ) : (
            <p className="text-[16px] sm:text-[17px] leading-relaxed text-ink whitespace-pre-wrap break-words">
              {selectedIdea.content}
            </p>
          )}

          {/* Compact Metadata & Single-Row Actions */}
          <div className="pt-1 space-y-2 text-[13px] leading-[18px] text-ink-muted">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <span className="font-mono" title={formatFullDateTime(selectedIdea.capturedAt)}>
                {formatCapturedTime(selectedIdea.capturedAt)}
              </span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setShowLocationDetails((v) => !v)}
                aria-expanded={showLocationDetails}
                className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 transition-colors cursor-pointer ${
                  selectedIdea.placeLabel || (selectedIdea.lat !== null && selectedIdea.lng !== null)
                    ? 'text-brand-text hover:bg-tint font-medium'
                    : 'text-ink-muted hover:bg-subtle'
                }`}
                title="Lihat atau ubah detail lokasi"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[160px] sm:max-w-[220px]">
                  {formatShortPlace(selectedIdea.placeLabel, selectedIdea.lat, selectedIdea.lng) ??
                    'Tambah lokasi'}
                </span>
              </button>
            </div>

            {(showLocationDetails || isEditingPlace) && (
              <div className="rounded-xl bg-canvas/70 border border-line px-3 py-2.5 space-y-1.5 text-xs">
                {isEditingPlace ? (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={draftPlace}
                        onChange={(e) => setDraftPlace(e.target.value)}
                        placeholder="Nama tempat (mis. Kafe Sudut, Kereta)"
                        className="flex-1 min-w-[180px] min-h-[38px] px-3 rounded-lg border border-line-strong bg-surface text-xs text-ink focus:outline-none focus:border-brand"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSavePlace()}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-brand text-brand-fg cursor-pointer"
                        aria-label="Simpan nama tempat"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingPlace(false)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-subtle text-ink-muted cursor-pointer"
                        aria-label="Batal ubah tempat"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    {selectedIdea.lat !== null && selectedIdea.lng !== null && (
                      <p className="font-mono text-[11px] text-ink-muted">
                        Koordinat: {formatCoords(selectedIdea.lat, selectedIdea.lng)}
                        {selectedIdea.accuracyM ? ` (±${selectedIdea.accuracyM}m)` : ''}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-medium text-ink break-words">
                        {selectedIdea.placeLabel
                          ? selectedIdea.placeLabel
                          : selectedIdea.lat !== null && selectedIdea.lng !== null
                            ? 'Koordinat tercatat (belum ada nama tempat)'
                            : 'Belum ada lokasi'}
                      </p>
                      {selectedIdea.lat !== null && selectedIdea.lng !== null && (
                        <p className="font-mono text-[11px] text-ink-muted">
                          {formatCoords(selectedIdea.lat, selectedIdea.lng)}
                          {selectedIdea.accuracyM ? ` · ±${selectedIdea.accuracyM}m` : ''}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsEditingPlace(true)}
                      className="text-brand-text hover:underline font-medium shrink-0 cursor-pointer py-0.5"
                    >
                      {selectedIdea.placeLabel ? 'Ubah tempat' : 'Beri nama'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {confirmDelete ? (
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-danger">
                  {totalDescendants > 0
                    ? `Hapus beserta ${totalDescendants} kelanjutan?`
                    : 'Hapus ide ini?'}
                </span>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => void onDeleteCascade(selectedIdea.id)}
                    className="min-h-[36px] px-3.5 rounded-pill bg-danger text-danger-fg text-xs font-semibold hover:opacity-90 cursor-pointer"
                  >
                    Ya, hapus
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[36px] px-3.5 rounded-pill border border-line-strong bg-surface text-xs font-medium text-ink-soft cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </div>
            ) : (
              <div className="pt-1 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  {isRootIdea && (
                    selectedIdea.aiSummary ? (
                      <button
                        type="button"
                        onClick={() => setShowSummaryDetails((v) => !v)}
                        aria-expanded={showSummaryDetails}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-pill bg-tint text-accent-text hover:opacity-90 text-xs font-medium whitespace-nowrap transition-opacity cursor-pointer"
                      >
                        <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>{showSummaryDetails ? 'Tutup ringkasan' : 'Lihat ringkasan'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!isOnline || isSummarizing || (aiQuota !== null && aiQuota.remaining <= 0)}
                        onClick={() => void handleTriggerSummary()}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-pill bg-subtle text-brand-text hover:bg-tint disabled:opacity-45 disabled:cursor-not-allowed text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
                      >
                        {isSummarizing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {isSummarizing
                            ? 'Merangkum…'
                            : aiQuota
                              ? `Rangkum (${aiQuota.remaining}/${aiQuota.limit})`
                              : 'Rangkum'}
                        </span>
                      </button>
                    )
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsEditingContent((v) => !v)}
                    aria-label="Sunting teks"
                    title="Sunting teks"
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-ink-soft hover:bg-subtle transition-colors cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Hapus catatan"
                    title="Hapus"
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-danger hover:bg-danger-bg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {!isOnline && !selectedIdea.aiSummary && isRootIdea && (
              <p className="text-[11px] text-ink-muted">
                Ringkasan AI memerlukan koneksi internet.
              </p>
            )}

            {summaryError && (
              <p className="text-xs text-danger leading-relaxed">{summaryError}</p>
            )}
          </div>
        </div>

        {/* AI Summary Panel (collapsed behind clickable badge) */}
        {selectedIdea.aiSummary && showSummaryDetails && (
          <section
            aria-labelledby="ai-summary-heading"
            className="rounded-xl bg-tint border border-line-strong p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                id="ai-summary-heading"
                className="font-display text-sm font-bold text-brand-text flex items-center gap-1.5"
              >
                <BadgeCheck className="w-4 h-4 shrink-0" />
                <span>Ringkasan gagasan</span>
              </h3>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!isOnline || isSummarizing || (aiQuota !== null && aiQuota.remaining <= 0)}
                  onClick={() => void handleTriggerSummary()}
                  className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg text-xs font-medium text-brand-text hover:bg-surface/70 disabled:opacity-45 cursor-pointer"
                >
                  {isSummarizing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{isSummarizing ? 'Memperbarui…' : 'Perbarui'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSummaryDetails(false);
                    void onClearSummary(selectedIdea.id);
                  }}
                  className="min-h-[32px] px-2.5 rounded-lg text-xs font-medium text-ink-muted hover:bg-surface/70 cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-ink">
              {selectedIdea.aiSummary.ringkasan}
            </p>

            {selectedIdea.aiSummary.poinKunci.length > 0 && (
              <ul className="space-y-1 text-sm text-ink-soft pl-4 list-disc">
                {selectedIdea.aiSummary.poinKunci.map((point, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {point}
                  </li>
                ))}
              </ul>
            )}

            {selectedIdea.aiSummary.langkahBerikutnya && (
              <p className="pt-2 border-t border-line text-xs sm:text-sm text-ink-soft leading-relaxed">
                <span className="font-semibold text-brand-text">Langkah berikut:</span>{' '}
                {selectedIdea.aiSummary.langkahBerikutnya}
              </p>
            )}
          </section>
        )}

        {/* Pohon pemikiran multi-level (semua turunan, dengan indentasi) */}
        {descendants.map(({ idea: child, depth }) => (
          <ChildThoughtItem
            key={child.id}
            child={child}
            depth={depth}
            onSelectIdea={onSelectIdea}
            onUpdateContent={onUpdateContent}
            onDeleteCascade={onDeleteCascade}
          />
        ))}
      </motion.article>
      </div>

      {/* Bottom ChatGPT-style Pill Input to Continue the Thread (any level) */}
      <div
        className={`sticky z-20 pt-2 transition-all ${
          isContinuationFocused
            ? 'bottom-[max(0.5rem,env(safe-area-inset-bottom))]'
            : 'bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-4'
        }`}
      >
        <CaptureComposer
          variant="pill"
          compact
          placeholder={isRootIdea ? 'Tambahkan kelanjutan…' : 'Tambahkan turunan…'}
          submitLabel="Tambahkan"
          gpsEnabled={gpsEnabled}
          geoStatus={geoStatus}
          onWarmLocation={onWarmLocation}
          onFocusChange={(focused) => {
            setIsContinuationFocused(focused);
            onComposerFocusChange?.(focused);
          }}
          onSave={(payload) => onAddChildIdea(selectedIdea.id, payload)}
        />
      </div>
    </div>
  );
};
