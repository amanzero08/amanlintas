import React from 'react';
import { ChevronRight, FileText } from 'lucide-react';
import { formatCapturedTime, formatShortPlace } from '../lib/ideaTree';
import type { Idea } from '../types/idea';

interface IdeaCardProps {
  idea: Idea;
  branchCount: number;
  editedAt?: string | null;
  isSelected?: boolean;
  onSelect: (id: string) => void;
}

export const IdeaCard: React.FC<IdeaCardProps> = ({
  idea,
  branchCount,
  editedAt = null,
  isSelected = false,
  onSelect,
}) => {
  const locationText = formatShortPlace(idea.placeLabel, idea.lat, idea.lng);

  return (
    <button
      type="button"
      onClick={() => onSelect(idea.id)}
      className={`w-full text-left rounded-2xl p-4 sm:p-5 border transition-colors min-h-[56px] cursor-pointer group ${
        isSelected
          ? 'bg-tint border-brand'
          : 'bg-surface border-line hover:border-line-strong'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-base leading-6 text-ink line-clamp-4 whitespace-pre-wrap break-words flex-1">
          {idea.content}
        </p>
        <ChevronRight
          className={`w-4 h-4 mt-1 shrink-0 transition-transform group-hover:translate-x-0.5 ${
            isSelected ? 'text-brand-text' : 'text-ink-muted'
          }`}
        />
        {idea.aiSummary && (
          <>
            <span aria-hidden="true">·</span>
            <span
              title="Sudah ada ringkasan"
              aria-label="Sudah ada ringkasan"
              className="inline-flex items-center text-accent-text"
            >
              <FileText className="w-3.5 h-3.5" />
            </span>
          </>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-[18px] text-ink-muted">
        <span className="font-mono">{formatCapturedTime(idea.capturedAt)}</span>
        {locationText && (
          <>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[180px] sm:max-w-[240px]">{locationText}</span>
          </>
        )}
        {branchCount > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-brand-text">
              {branchCount} pemikiran turunan
            </span>
          </>
        )}
        {editedAt && (
          <>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-pill bg-tint text-accent-text text-[11px] font-medium">
              Diperbarui {formatCapturedTime(editedAt)}
            </span>
          </>
        )}
        {idea.aiSummary && (
          <>
            <span aria-hidden="true">·</span>
            <span
              title="Sudah ada ringkasan"
              aria-label="Sudah ada ringkasan"
              className="inline-flex items-center text-accent-text"
            >
              <FileText className="w-3.5 h-3.5" />
            </span>
          </>
        )}
      </div>
    </button>
  );
};
