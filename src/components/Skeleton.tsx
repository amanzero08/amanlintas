import React from 'react';

export const IdeaCardSkeleton: React.FC = () => (
  <div
    aria-hidden="true"
    className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3 animate-pulse"
  >
    <div className="space-y-2">
      <div className="h-4 bg-subtle rounded-lg w-11/12" />
      <div className="h-4 bg-subtle rounded-lg w-3/4" />
    </div>
    <div className="flex items-center gap-2 pt-1">
      <div className="h-3 bg-subtle rounded-md w-24" />
      <div className="h-3 bg-subtle rounded-md w-12" />
      <div className="h-3 bg-subtle rounded-md w-28" />
    </div>
  </div>
);

export const ListLoadingSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="space-y-3" role="status" aria-label="Memuat catatan">
    {Array.from({ length: count }).map((_, idx) => (
      <IdeaCardSkeleton key={idx} />
    ))}
    <span className="sr-only">Memuat catatan Anda…</span>
  </div>
);

export const AppBootSkeleton: React.FC = () => (
  <div
    className="min-h-screen flex flex-col bg-canvas text-ink"
    role="status"
    aria-label="Memuat aplikasi"
  >
    <header className="h-[58px] border-b border-line bg-canvas/90">
      <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between animate-pulse">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-subtle" />
          <div className="space-y-1.5">
            <div className="h-4 w-24 rounded-md bg-subtle" />
            <div className="h-2.5 w-36 rounded-md bg-subtle" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-subtle" />
          <div className="w-8 h-8 rounded-full bg-subtle" />
        </div>
      </div>
    </header>

    <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        <div className="lg:col-span-6 space-y-6">
          <div className="rounded-card bg-surface border border-line p-4 sm:p-5 space-y-3 animate-pulse">
            <div className="h-24 rounded-xl bg-subtle/70" />
            <div className="pt-3 border-t border-line flex items-center justify-between">
              <div className="h-3.5 w-28 rounded-md bg-subtle" />
              <div className="flex items-center gap-2">
                <div className="h-10 w-24 rounded-pill bg-subtle" />
                <div className="h-10 w-24 rounded-pill bg-subtle" />
              </div>
            </div>
          </div>
          <ListLoadingSkeleton count={2} />
        </div>
        <div className="hidden lg:block lg:col-span-6">
          <div className="rounded-2xl bg-surface border border-line p-8 space-y-3 animate-pulse">
            <div className="w-10 h-10 rounded-xl bg-subtle mx-auto" />
            <div className="h-5 w-48 rounded-lg bg-subtle mx-auto" />
            <div className="h-3.5 w-72 rounded-lg bg-subtle mx-auto" />
          </div>
        </div>
      </div>
    </main>
    <span className="sr-only">Memuat ruang Anda…</span>
  </div>
);

