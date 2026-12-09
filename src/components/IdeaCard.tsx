import React from 'react';
import { BadgeCheck, ChevronRight, GitBranch } from 'lucide-react';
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
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 text-[13px] leading-[18px] text-ink-muted">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono shrink-0">{formatCapturedTime(idea.capturedAt)}</span>
          {locationText && (
            <>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="truncate">{locationText}</span>
            </>
          )}
        </div>

        {(branchCount > 0 || editedAt || idea.aiSummary) && (
          <div className="flex items-center gap-2 shrink-0">
            {branchCount > 0 && (
              <span
                title={`${branchCount} pemikiran turunan`}
                aria-label={`${branchCount} pemikiran turunan`}
                className="inline-flex items-center gap-1 font-medium text-brand-text font-mono text-xs"
              >
                <GitBranch className="w-3.5 h-3.5 shrink-0" />
                <span>{branchCount}</span>
              </span>
            )}
            {editedAt && (
              <span
                title={`Diperbarui ${formatCapturedTime(editedAt)}`}
                className="inline-flex items-center px-2 py-0.5 rounded-pill bg-tint text-accent-text text-[11px] font-medium"
              >
                Diperbarui
              </span>
            )}
            {idea.aiSummary && (
              <span
                title="Sudah ada ringkasan"
                aria-label="Sudah ada ringkasan"
                className="inline-flex items-center text-accent-text"
              >
                <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
              </span>
            )}
          </div>
        )}
      </div>
    </button>
  );
};
