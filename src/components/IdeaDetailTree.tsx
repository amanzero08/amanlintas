import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  GitBranch,
  MapPin,
  Pencil,
  Trash2,
  Check,
  X,
  BadgeCheck,
  RefreshCw,
  Loader2,
  Plus,
} from 'lucide-react';
import type { GeoStatus } from '../hooks/useGeolocation';
import {
  countAllDescendants,
  formatCapturedTime,
  formatCoords,
  formatFullDateTime,
  formatShortPlace,
  getAncestors,
  getDirectChildren,
} from '../lib/ideaTree';
import type { AiQuotaInfo, Idea, IdeaSource } from '../types/idea';
import { CaptureComposer } from './CaptureComposer';

interface IdeaDetailTreeProps {
  ideas: Idea[];
  selectedIdea: Idea;
  isOnline: boolean;
  aiQuota: AiQuotaInfo | null;
  gpsEnabled: boolean;
  geoStatus: GeoStatus;
  onWarmLocation: () => void;
  onSelectIdea: (id: string) => void;
  onBack?: () => void;
  onAddChildIdea: (parentId: string, payload: { content: string; source: IdeaSource }) => Promise<void>;
  onUpdateContent: (id: string, content: string) => Promise<void>;
  onUpdatePlaceLabel: (id: string, placeLabel: string | null) => Promise<void>;
  onDeleteCascade: (id: string) => Promise<void>;
  onSummarizeIdea: (id: string) => Promise<void>;
  onClearSummary: (id: string) => Promise<void>;
}

interface TreeBranchProps {
  node: Idea;
  ideas: Idea[];
  depth: number;
  onSelectIdea: (id: string) => void;
}

const TreeBranchNode: React.FC<TreeBranchProps> = ({ node, ideas, depth, onSelectIdea }) => {
  const children = getDirectChildren(ideas, node.id);
  const [expanded, setExpanded] = useState(true);
  const locationText = formatShortPlace(node.placeLabel, node.lat, node.lng);

  return (
    <div className={depth > 0 ? 'pl-4 ml-2 border-l border-line' : ''}>
      <div className="py-2">
        <div className="rounded-xl bg-surface border border-line p-3.5 transition-colors hover:border-line-strong">
          <div className="flex items-start gap-2">
            {children.length > 0 && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="min-h-[36px] min-w-[36px] -ml-1 -mt-1 flex items-center justify-center rounded-lg text-ink-muted hover:bg-subtle cursor-pointer shrink-0"
                aria-label={expanded ? 'Tutup cabang' : 'Buka cabang'}
              >
                {expanded ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectIdea(node.id)}
              className="flex-1 text-left cursor-pointer min-h-[36px]"
            >
              <p className="text-sm sm:text-[15px] leading-relaxed text-ink whitespace-pre-wrap break-words">
                {node.content}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                <span className="font-mono">{formatCapturedTime(node.capturedAt)}</span>
                {locationText && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{locationText}</span>
                  </>
                )}
                {children.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-brand-text font-medium">
                      {children.length} cabang
                    </span>
                  </>
                )}
              </div>
            </button>
          </div>
        </div>
      </div>

      {expanded && children.length > 0 && (
        <div className="space-y-0.5">
          {children.map((child) => (
            <TreeBranchNode
              key={child.id}
              node={child}
              ideas={ideas}
              depth={depth + 1}
              onSelectIdea={onSelectIdea}
            />
          ))}
        </div>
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
  onWarmLocation,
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
  const [showBranchComposer, setShowBranchComposer] = useState(false);
  const [showSummaryDetails, setShowSummaryDetails] = useState(false);
  const [draftPlace, setDraftPlace] = useState(selectedIdea.placeLabel ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const ancestors = getAncestors(ideas, selectedIdea.id);
  const directChildren = getDirectChildren(ideas, selectedIdea.id);
  const totalDescendants = countAllDescendants(ideas, selectedIdea.id);
  const isRootIdea = selectedIdea.parentId === null;

  React.useEffect(() => {
    setIsEditingContent(false);
    setDraftContent(selectedIdea.content);
    setIsEditingPlace(false);
    setShowLocationDetails(false);
    setShowBranchComposer(false);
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

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* Top Bar & Ancestor Breadcrumbs */}
      <div className="flex flex-wrap items-center gap-2">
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

        {ancestors.length > 0 && (
          <nav aria-label="Jalur pemikiran" className="flex flex-wrap items-center gap-1 text-xs text-ink-muted">
            {ancestors.map((anc) => (
              <React.Fragment key={anc.id}>
                <button
                  type="button"
                  onClick={() => onSelectIdea(anc.id)}
                  className="min-h-[36px] px-1.5 rounded-lg hover:text-brand-text hover:underline truncate max-w-[140px] cursor-pointer"
                  title={anc.content}
                >
                  {anc.content}
                </button>
                <span aria-hidden="true">/</span>
              </React.Fragment>
            ))}
            <span className="font-medium text-ink px-1">
              Saat ini
            </span>
          </nav>
        )}
      </div>

      {/* Main Focused Idea Card */}
      <article className="rounded-card bg-surface border border-line p-4 sm:p-5">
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
                  className="min-h-[44px] px-4 rounded-pill border border-line-strong text-sm font-medium text-ink-muted hover:bg-subtle cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveContent()}
                  className="min-h-[44px] px-5 rounded-pill bg-brand hover:bg-brand-hover text-brand-fg text-sm font-semibold cursor-pointer"
                >
                  Simpan perubahan
                </button>
            </div>
          </div>
        ) : (
          <p className="text-[17px] sm:text-lg leading-relaxed text-ink whitespace-pre-wrap break-words">
            {selectedIdea.content}
          </p>
        )}

        {/* Compact Unboxed Metadata */}
        <div className="mt-3 pt-3 border-t border-line space-y-2 text-[13px] leading-[18px] text-ink-muted">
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
              <span className="truncate max-w-[140px] sm:max-w-[200px]">
                {formatShortPlace(selectedIdea.placeLabel, selectedIdea.lat, selectedIdea.lng) ??
                  'Tambah lokasi'}
              </span>
            </button>
          </div>

          {/* Expandable Location Details / Manual Label Editor */}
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

          {/* Actions Row */}
          {confirmDelete ? (
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-danger">
                {totalDescendants > 0
                  ? `Hapus beserta ${totalDescendants} pemikiran?`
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

          {!isOnline && !selectedIdea.aiSummary && (
            <p className="text-[11px] text-ink-muted">
              Ringkasan AI memerlukan koneksi internet.
            </p>
          )}

          {summaryError && (
            <p className="text-xs text-danger leading-relaxed">
              {summaryError}
            </p>
          )}
        </div>
      </article>

      {/* AI Summary Section (collapsed behind clickable badge until opened) */}
      {selectedIdea.aiSummary && showSummaryDetails && (
        <section
          aria-labelledby="ai-summary-heading"
          className="rounded-2xl bg-tint border border-line-strong p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              id="ai-summary-heading"
              className="font-display text-sm font-bold text-brand-text flex items-center gap-2"
            >
              <BadgeCheck className="w-4 h-4 shrink-0" />
              <span>Ringkasan gagasan</span>
            </h3>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!isOnline || isSummarizing || (aiQuota !== null && aiQuota.remaining <= 0)}
                onClick={() => void handleTriggerSummary()}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-brand-text hover:bg-surface/70 disabled:opacity-45 cursor-pointer"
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
                className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-ink-muted hover:bg-surface/70 cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-ink">
            {selectedIdea.aiSummary.ringkasan}
          </p>

          {selectedIdea.aiSummary.poinKunci.length > 0 && (
            <ul className="space-y-1.5 text-sm text-ink-soft pl-4 list-disc">
              {selectedIdea.aiSummary.poinKunci.map((point, idx) => (
                <li key={idx} className="leading-relaxed">
                  {point}
                </li>
              ))}
            </ul>
          )}

          {selectedIdea.aiSummary.langkahBerikutnya && (
            <p className="pt-2 border-t border-line text-xs sm:text-sm text-ink-soft leading-relaxed">
              <span className="font-semibold text-brand-text">
                Langkah berikut:
              </span>{' '}
              {selectedIdea.aiSummary.langkahBerikutnya}
            </p>
          )}

          <p className="text-[11px] text-ink-muted font-mono">
            Dirangkum {formatCapturedTime(selectedIdea.aiSummary.generatedAt)} · Tersimpan lokal
          </p>
        </section>
      )}

      {/* Notice when viewing a 1-level child thought */}
      {!isRootIdea && ancestors.length > 0 && (
        <div className="rounded-2xl bg-subtle/60 border border-line px-4 py-3 flex items-center justify-between gap-3">
          <p className="text-xs text-ink-soft">
            Ini adalah pemikiran turunan (1 tingkat).
          </p>
          <button
            type="button"
            onClick={() => onSelectIdea(ancestors[0].id)}
            className="text-xs font-semibold text-brand-text hover:underline shrink-0 cursor-pointer"
          >
            Ke ide utama →
          </button>
        </div>
      )}

      {/* Thought Tree */}
      {(isRootIdea || directChildren.length > 0) && (
        <section aria-labelledby="thought-tree-heading" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3
                id="thought-tree-heading"
                className="font-display text-sm font-bold text-ink flex items-center gap-1.5"
              >
                <GitBranch className="w-4 h-4 text-brand-text" />
                <span>Pohon pemikiran</span>
              </h3>
              <span className="text-xs text-ink-muted font-mono">
                ({totalDescendants})
              </span>
            </div>

            {isRootIdea && (
              <button
                type="button"
                onClick={() => setShowBranchComposer((v) => !v)}
                aria-expanded={showBranchComposer}
                className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-pill bg-subtle hover:bg-line text-xs font-semibold text-ink transition-colors cursor-pointer"
              >
                {showBranchComposer ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>Batal</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah</span>
                  </>
                )}
              </button>
            )}
          </div>

          {isRootIdea && showBranchComposer && (
            <CaptureComposer
              compact
              autoFocus
              placeholder="Tulis pertanyaan, pertimbangan, atau kelanjutan ide ini…"
              submitLabel="Tambah pemikiran"
              gpsEnabled={gpsEnabled}
              geoStatus={geoStatus}
              onWarmLocation={onWarmLocation}
              onSave={async (payload) => {
                await onAddChildIdea(selectedIdea.id, payload);
                setShowBranchComposer(false);
              }}
            />
          )}

          {directChildren.length === 0 ? (
            !showBranchComposer && (
              <div className="rounded-2xl border border-dashed border-line-strong p-5 text-center space-y-2">
                <p className="text-xs sm:text-sm text-ink-muted">
                  Belum ada pemikiran turunan.
                </p>
                {isRootIdea && (
                  <button
                    type="button"
                    onClick={() => setShowBranchComposer(true)}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-pill bg-subtle hover:bg-line text-xs font-semibold text-ink transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah pemikiran turunan</span>
                  </button>
                )}
              </div>
            )
          ) : (
            <div className="space-y-1">
              {directChildren.map((child) => (
                <TreeBranchNode
                  key={child.id}
                  node={child}
                  ideas={ideas}
                  depth={0}
                  onSelectIdea={onSelectIdea}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
