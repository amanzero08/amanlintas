import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  Compass,
  Feather,
  Search,
  Settings,
  WifiOff,
  CheckCircle2,
  GitBranch,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { BrandMark, BrandWordmark } from './components/BrandMark';
import { CaptureComposer } from './components/CaptureComposer';
import { FloatingDockNav } from './components/FloatingDockNav';
import { OnboardingModal } from './components/OnboardingModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AppBootSkeleton, IdeaCardSkeleton, ListLoadingSkeleton } from './components/Skeleton';
import { UserAvatar } from './components/UserAvatar';

const IdeaDetailTree = lazy(() =>
  import('./components/IdeaDetailTree').then((m) => ({ default: m.IdeaDetailTree }))
);
const SettingsAndPrivacy = lazy(() =>
  import('./components/SettingsAndPrivacy').then((m) => ({ default: m.SettingsAndPrivacy }))
);
import { useAuth } from './hooks/useAuth';
import { reverseGeocode, useGeolocation } from './hooks/useGeolocation';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { deleteAccount } from './lib/accountApi';
import {
  extractIdeaTitle,
  flattenDescendantsForSummary,
  getAncestors,
} from './lib/ideaTree';
import { fetchAiQuota, requestIdeaSummary, SummarizeApiError } from './lib/summarizeApi';
import {
  applyThemePreference,
  clearLocalAppData,
  clearLocalIdeas,
  deleteIdeaCascade,
  importIdeas,
  loadIdeas,
  loadSettings,
  replaceLocalIdeas,
  restoreSampleSeedIdeas,
  saveIdea,
  saveSettings,
  updateIdeaFields,
} from './lib/storage';
import {
  fetchCloudIdeaSnapshot,
  fetchCloudSettings,
  flushPendingSync,
  normalizeIdeaUuids,
  upsertCloudSettings,
} from './lib/supabaseSync';
import { mergeLocalAndCloudForSync } from './lib/syncMerge';
import {
  clearSyncQueue,
  getDirtyIdeaIds,
  getPendingDeleteIds,
  getPendingSyncCount,
  markIdeasDeleted,
  markIdeasDirty,
} from './lib/syncQueue';
import type { AiQuotaInfo, AppSettings, GeoFix, Idea, IdeaSource } from './types/idea';

type ActiveTab = 'capture' | 'explore' | 'settings';
type ExploreSort = 'newest' | 'oldest';

export default function App() {
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTab, setActiveTab] = useState<ActiveTab>('capture');
  const [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [exploreSort, setExploreSort] = useState<ExploreSort>('newest');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isComposerFocused, setIsComposerFocused] = useState(false);
  const [aiQuota, setAiQuota] = useState<AiQuotaInfo | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(() => getPendingSyncCount());

  const isOnline = useOnlineStatus();
  const {
    isConfigured: isAuthConfigured,
    user,
    isLoading: isAuthLoading,
    signInWithPassword,
    signUpWithPassword,
    signInWithMagicLink,
    signOut,
  } = useAuth();
  const { status: geoStatus, warmLocation, getImmediateFix, inflightPromiseRef } = useGeolocation(
    settings.gpsEnabled
  );

  const mainInputRef = useRef<HTMLTextAreaElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const listScrollYRef = useRef<number>(0);
  const detailPanelRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3400);
  }, []);

  const refreshPendingSync = useCallback(() => {
    setPendingSyncCount(getPendingSyncCount());
  }, []);

  const flushSyncNow = useCallback(async (): Promise<number> => {
    if (!user) {
      const remaining = getPendingSyncCount();
      setPendingSyncCount(remaining);
      return remaining;
    }
    const remaining = await flushPendingSync(user.id);
    setPendingSyncCount(remaining);
    return remaining;
  }, [user]);

  const scheduleSync = useCallback(() => {
    refreshPendingSync();
    void flushSyncNow();
  }, [flushSyncNow, refreshPendingSync]);

  const markDirtyAndSync = useCallback(
    (ids: string[]) => {
      markIdeasDirty(ids);
      scheduleSync();
    },
    [scheduleSync]
  );

  const handleFlushSync = useCallback(async () => {
    const remaining = await flushSyncNow();
    if (remaining === 0) {
      showToast('Semua perubahan sudah tersinkron.');
    } else if (!navigator.onLine) {
      showToast('Masih offline. Perubahan tetap tersimpan di perangkat.');
    } else {
      showToast('Sebagian perubahan belum tersinkron. Akan dicoba lagi otomatis.');
    }
  }, [flushSyncNow, showToast]);

  useEffect(() => {
    if (!user) {
      setIdeas([]);
      setSelectedIdeaId(null);
      setIsLoading(false);
      setPendingSyncCount(0);
      return;
    }

    let active = true;
    setIsLoading(true);

    const syncUserWorkspace = async () => {
      try {
        const rawLocal = await loadIdeas();
        const { normalized: initialLocal, changed } = normalizeIdeaUuids(rawLocal);
        if (changed) {
          await replaceLocalIdeas(initialLocal);
        }

        if (active && initialLocal.length > 0) {
          setIdeas(initialLocal);
        }

        if (!navigator.onLine) {
          if (active) {
            setIdeas(initialLocal);
            setIsLoading(false);
          }
          setPendingSyncCount(getPendingSyncCount());
          return;
        }

        const [snapshot, cloudSettings, quota] = await Promise.all([
          fetchCloudIdeaSnapshot(user.id),
          fetchCloudSettings(user.id),
          fetchAiQuota(),
        ]);

        if (!active) return;
        if (quota) {
          setAiQuota(quota);
        }

        if (cloudSettings) {
          setSettings(cloudSettings);
          saveSettings(cloudSettings);
        } else {
          void upsertCloudSettings(user.id, loadSettings());
        }

        if (snapshot === null) {
          if (active) {
            setIdeas(initialLocal);
            setIsLoading(false);
          }
          setPendingSyncCount(getPendingSyncCount());
          return;
        }

        // Baca ulang setelah fetch agar ide yang dibuat selama menunggu
        // (atau perubahan lain) tidak tertimpa hasil merge.
        const latestRaw = await loadIdeas();
        const { normalized: latestLocal, changed: latestChanged } = normalizeIdeaUuids(latestRaw);
        if (latestChanged) {
          await replaceLocalIdeas(latestLocal);
        }

        const dirtyIds = new Set(getDirtyIdeaIds());
        const pendingDeleteIds = new Set(getPendingDeleteIds());
        const { merged, toUpload } = mergeLocalAndCloudForSync({
          local: latestLocal,
          cloud: snapshot.ideas,
          cloudDeletedAt: snapshot.deletedAtById,
          dirtyIds,
          pendingDeleteIds,
        });

        const preserved = await replaceLocalIdeas(merged, {
          preserveUnlisted: true,
          removeIds: [...Object.keys(snapshot.deletedAtById), ...pendingDeleteIds],
        });
        if (preserved.length > 0) {
          markIdeasDirty(preserved.map((idea) => idea.id));
        }
        const nextIdeas =
          preserved.length > 0
            ? [...preserved, ...merged].sort(
                (a, b) => new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime()
              )
            : merged;
        if (active) {
          setIdeas(nextIdeas);
          setIsLoading(false);
        }

        if (toUpload.length > 0) {
          markIdeasDirty(toUpload.map((idea) => idea.id));
        }
        setPendingSyncCount(getPendingSyncCount());
        const remaining = await flushPendingSync(user.id);
        if (active) setPendingSyncCount(remaining);
      } catch {
        if (active) setIsLoading(false);
        setPendingSyncCount(getPendingSyncCount());
      }
    };

    void syncUserWorkspace();

    return () => {
      active = false;
    };
  }, [user?.id, isOnline]);

  useEffect(() => {
    applyThemePreference(settings.theme);
    if (settings.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyThemePreference('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [settings.theme]);

  useEffect(() => {
    if (!user || isLoading) return;
    if (ideas.length > 0) return;
    try {
      const doneKey = `amanlintas_onboarding_done_${user.id}`;
      if (localStorage.getItem(doneKey) !== 'true') {
        setShowOnboarding(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, [ideas.length, isLoading, user]);

  const dismissOnboarding = useCallback(
    (focusComposer = false) => {
      setShowOnboarding(false);
      if (user) {
        try {
          localStorage.setItem(`amanlintas_onboarding_done_${user.id}`, 'true');
        } catch {
          // Ignore storage errors
        }
      }
      if (focusComposer) {
        setSelectedIdeaId(null);
        setActiveTab('capture');
        window.setTimeout(() => mainInputRef.current?.focus(), 60);
      }
    },
    [user]
  );

  // Callback stabil agar focus trap tidak di-reset setiap render App.
  const handleCloseOnboarding = useCallback(() => dismissOnboarding(false), [dismissOnboarding]);
  const handleStartCaptureFromOnboarding = useCallback(
    () => dismissOnboarding(true),
    [dismissOnboarding]
  );

  const handleUpdateSettings = useCallback(
    (next: AppSettings) => {
      setSettings(next);
      saveSettings(next);
      if (user) {
        void upsertCloudSettings(user.id, next);
      }
    },
    [user]
  );

  const handleSignOut = useCallback(async () => {
    // Kesempatan terakhir untuk menyelamatkan perubahan sebelum cache lokal
    // dihapus. Kegagalan tidak memblokir logout; konfirmasi sudah dilakukan
    // di halaman Pengaturan.
    if (user && navigator.onLine) {
      await flushPendingSync(user.id);
    }
    setSelectedIdeaId(null);
    setIdeas([]);
    setAiQuota(null);
    await clearLocalIdeas();
    clearSyncQueue();
    setPendingSyncCount(0);
    await signOut();
  }, [signOut, user]);

  const handleDeleteAccount = useCallback(async () => {
    await deleteAccount();
    if (user) {
      try {
        localStorage.removeItem(`amanlintas_onboarding_done_${user.id}`);
      } catch {
        // Abaikan kegagalan storage.
      }
    }
    setSelectedIdeaId(null);
    setIdeas([]);
    setAiQuota(null);
    await clearLocalAppData();
    clearSyncQueue();
    setPendingSyncCount(0);
    setSettings(loadSettings());
    await signOut();
  }, [signOut, user]);

  const enrichPlaceInBackground = useCallback(
    async (ideaId: string, lat: number, lng: number) => {
      if (!settings.reverseGeocodeEnabled || !navigator.onLine) return;
      const label = await reverseGeocode(lat, lng);
      if (!label) return;
      const updated = await updateIdeaFields(ideaId, {
        placeLabel: label,
        updatedAt: new Date().toISOString(),
      });
      if (updated) {
        setIdeas((prev) => prev.map((item) => (item.id === ideaId ? updated : item)));
        markDirtyAndSync([ideaId]);
      }
    },
    [markDirtyAndSync, settings.reverseGeocodeEnabled]
  );

  const createAndSaveIdea = useCallback(
    async (
      parentId: string | null,
      payload: { content: string; source: IdeaSource; includeLocation?: boolean }
    ) => {
      const nowIso = new Date().toISOString();
      const shouldAttachLocation = payload.includeLocation ?? settings.gpsEnabled;
      const immediateFix = shouldAttachLocation ? getImmediateFix(true) : null;
      const resolvedParentId =
        parentId && ideas.some((item) => item.id === parentId) ? parentId : null;

      const newIdea: Idea = {
        id: crypto.randomUUID(),
        parentId: resolvedParentId,
        content: payload.content,
        source: payload.source,
        capturedAt: nowIso,
        createdAt: nowIso,
        lat: immediateFix?.lat ?? null,
        lng: immediateFix?.lng ?? null,
        accuracyM: immediateFix?.accuracyM ?? null,
        placeLabel: null,
      };

      await saveIdea(newIdea);
      setIdeas((prev) => [newIdea, ...prev]);
      markDirtyAndSync([newIdea.id]);

      if (!navigator.onLine) {
        showToast('Tidak ada koneksi. Ide Anda tetap tersimpan aman di perangkat.');
      } else if (shouldAttachLocation && (geoStatus === 'denied' || geoStatus === 'unavailable')) {
        showToast('Tidak masalah. Ide Anda tetap tersimpan, hanya tanpa lokasi.');
      } else {
        showToast('Tersimpan. Ide Anda aman.');
      }

      if (immediateFix) {
        void enrichPlaceInBackground(newIdea.id, immediateFix.lat, immediateFix.lng);
        return;
      }

      if (shouldAttachLocation && geoStatus !== 'denied') {
        const pendingFix: Promise<GeoFix | null> =
          inflightPromiseRef.current ?? warmLocation(true);
        void pendingFix.then(async (fix) => {
          if (!fix) return;
          const patched = await updateIdeaFields(newIdea.id, {
            lat: fix.lat,
            lng: fix.lng,
            accuracyM: fix.accuracyM,
            updatedAt: new Date().toISOString(),
          });
          if (patched) {
            setIdeas((prev) => prev.map((item) => (item.id === newIdea.id ? patched : item)));
            markDirtyAndSync([newIdea.id]);
            void enrichPlaceInBackground(newIdea.id, fix.lat, fix.lng);
          }
        });
      }
    },
    [
      enrichPlaceInBackground,
      geoStatus,
      getImmediateFix,
      ideas,
      inflightPromiseRef,
      markDirtyAndSync,
      settings.gpsEnabled,
      showToast,
      warmLocation,
    ]
  );

  const handleUpdateContent = useCallback(async (id: string, content: string) => {
    const updatedAt = new Date().toISOString();
    const updated = await updateIdeaFields(id, { content, updatedAt });
    if (updated) {
      setIdeas((prev) => prev.map((item) => (item.id === id ? updated : item)));
      markDirtyAndSync([id]);
      showToast('Perubahan disimpan.');
    }
  }, [markDirtyAndSync, showToast]);

  const handleUpdatePlaceLabel = useCallback(async (id: string, placeLabel: string | null) => {
    const updatedAt = new Date().toISOString();
    const updated = await updateIdeaFields(id, { placeLabel, updatedAt });
    if (updated) {
      setIdeas((prev) => prev.map((item) => (item.id === id ? updated : item)));
      markDirtyAndSync([id]);
      showToast('Nama tempat diperbarui.');
    }
  }, [markDirtyAndSync, showToast]);

  const handleDeleteCascade = useCallback(
    async (id: string) => {
      const deletedIds = await deleteIdeaCascade(id);
      const deletedSet = new Set(deletedIds);
      setIdeas((prev) => prev.filter((item) => !deletedSet.has(item.id)));
      setSelectedIdeaId((prevSelected) =>
        prevSelected && deletedSet.has(prevSelected) ? null : prevSelected
      );
      markIdeasDeleted(deletedIds);
      scheduleSync();
      showToast('Catatan dihapus.');
    },
    [scheduleSync, showToast]
  );

  const handleImportJson = useCallback(async (rawItems: unknown[]) => {
    const count = await importIdeas(rawItems);
    const refreshed = await loadIdeas();
    const { normalized, changed } = normalizeIdeaUuids(refreshed);
    if (changed) {
      await replaceLocalIdeas(normalized);
    }
    setIdeas(normalized);
    if (normalized.length > 0) {
      markDirtyAndSync(normalized.map((idea) => idea.id));
    }
    return count;
  }, [markDirtyAndSync]);

  const handleRestoreSeeds = useCallback(async () => {
    const refreshed = await restoreSampleSeedIdeas();
    setIdeas(refreshed);
    if (refreshed.length > 0) {
      markDirtyAndSync(refreshed.map((idea) => idea.id));
    }
    showToast('Catatan contoh dimuat.');
  }, [markDirtyAndSync, showToast]);

  const handleSummarizeIdea = useCallback(
    async (id: string) => {
      const target = ideas.find((item) => item.id === id);
      if (!target) return;
      const branches = flattenDescendantsForSummary(ideas, id);
      try {
        const { summary: aiSummary, quota } = await requestIdeaSummary({
          ideaContent: target.content,
          placeLabel: target.placeLabel,
          capturedAt: target.capturedAt,
          branches,
        });
        if (quota) {
          setAiQuota(quota);
        }
        const updatedAt = new Date().toISOString();
        const updated = await updateIdeaFields(id, { aiSummary, updatedAt });
        if (updated) {
          setIdeas((prev) => prev.map((item) => (item.id === id ? updated : item)));
          markDirtyAndSync([id]);
          showToast('Ringkasan ide tersimpan.');
        }
      } catch (err) {
        if (err instanceof SummarizeApiError && err.quota) {
          setAiQuota(err.quota);
        }
        throw err;
      }
    },
    [ideas, markDirtyAndSync, showToast]
  );

  const handleClearSummary = useCallback(async (id: string) => {
    const updated = await updateIdeaFields(id, {
      aiSummary: null,
      updatedAt: new Date().toISOString(),
    });
    if (updated) {
      setIdeas((prev) => prev.map((item) => (item.id === id ? updated : item)));
      markDirtyAndSync([id]);
    }
  }, [markDirtyAndSync]);

  const rootIdeas = useMemo(() => {
    return ideas
      .filter((item) => item.parentId === null)
      .sort((a, b) => new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime());
  }, [ideas]);

  const filteredExploreIdeas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ideas
      .filter((item) => {
        if (!q && item.parentId !== null) {
          return false;
        }
        if (q) {
          const matchContent = item.content.toLowerCase().includes(q);
          const matchPlace = item.placeLabel?.toLowerCase().includes(q) ?? false;
          return matchContent || matchPlace;
        }
        return true;
      })
      .sort((a, b) => {
        const timeA = Date.parse(a.capturedAt) || 0;
        const timeB = Date.parse(b.capturedAt) || 0;
        return exploreSort === 'oldest' ? timeA - timeB : timeB - timeA;
      });
  }, [exploreSort, ideas, searchQuery]);

  const selectedIdea = useMemo(
    () => ideas.find((item) => item.id === selectedIdeaId) ?? null,
    [ideas, selectedIdeaId]
  );

  const orderedNavIds = useMemo(() => {
    const sourceList = activeTab === 'explore' ? filteredExploreIdeas : rootIdeas;
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of sourceList) {
      const rootId = item.parentId ?? item.id;
      if (!seen.has(rootId)) {
        seen.add(rootId);
        ids.push(rootId);
      }
    }
    return ids;
  }, [activeTab, filteredExploreIdeas, rootIdeas]);

  const handleSelectIdea = useCallback(
    (id: string) => {
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
      if (isMobile && selectedIdeaId === null) {
        listScrollYRef.current = window.scrollY;
      }
      setSelectedIdeaId(id);
      window.requestAnimationFrame(() => {
        if (isMobile) {
          window.scrollTo({ top: 0, behavior: 'auto' });
        } else {
          detailPanelRef.current?.scrollTo({ top: 0, behavior: 'auto' });
        }
      });
    },
    [selectedIdeaId]
  );

  const handleCloseDetail = useCallback(() => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
    setSelectedIdeaId(null);
    if (isMobile) {
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: listScrollYRef.current, behavior: 'auto' });
      });
    }
  }, []);

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'capture', label: 'Catat', icon: <Feather className="w-5 h-5" /> },
    { id: 'explore', label: 'Jelajah', icon: <Compass className="w-5 h-5" /> },
    { id: 'settings', label: 'Pengaturan', icon: <Settings className="w-5 h-5" /> },
  ];

  if (isAuthLoading) {
    return <AppBootSkeleton />;
  }

  if (!isAuthConfigured || !user) {
    return (
      <AuthGate
        isConfigured={isAuthConfigured}
        isOnline={isOnline}
        onSignIn={signInWithPassword}
        onSignUp={signUpWithPassword}
        onMagicLink={signInWithMagicLink}
      />
    );
  }

  const userAvatarUrl =
    typeof user.user_metadata?.avatar_url === 'string' ? user.user_metadata.avatar_url : null;
  const rawName =
    typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim().split(/\s+/)[0]
      : user.email?.split('@')[0] ?? 'teman';
  const displayName = rawName.charAt(0).toUpperCase() + rawName.slice(1);

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink pt-[52px]">
      {/* Fixed Top Header (52px height, solid background to prevent mobile scroll jitter) */}
      <header className="fixed top-0 left-0 right-0 z-30 h-[52px] bg-canvas border-b border-line">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => {
              setSelectedIdeaId(null);
              setActiveTab('capture');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
          >
            <BrandMark className="w-7 h-7 shrink-0" />
            <BrandWordmark />
          </button>

          {/* Zone 2: Desktop Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Navigasi utama">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    setActiveTab(item.id);
                    if (item.id === 'settings') setSelectedIdeaId(null);
                  }}
                  className={`min-h-[44px] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${isActive
                      ? 'border-brand text-ink'
                      : 'border-transparent text-ink-muted hover:text-ink'
                    }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Contextual Action + User Avatar */}
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => {
                setActiveTab('settings');
                setSelectedIdeaId(null);
              }}
              title={user.email ?? 'Akun Anda'}
              aria-label={user.email ? `Akun ${user.email}` : 'Buka pengaturan akun'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-subtle transition-colors cursor-pointer"
            >
              <UserAvatar
                email={user.email ?? null}
                avatarUrl={userAvatarUrl}
                tone={settings.avatarTone ?? 'indigo'}
                isActive={activeTab === 'settings'}
              />
            </button>
          </div>
        </div>
      </header>

      {/* Subtle Offline Notice */}
      {!isOnline && (
        <div className="bg-tint border-b border-line px-4 py-2 text-xs font-medium text-ink flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5 shrink-0 text-brand-text" />
          <span>Tidak ada koneksi — Ide Anda tetap tersimpan aman di perangkat.</span>
        </div>
      )}

      {/* Main Content Area */}
      <main
        className={`flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 ${
          activeTab === 'settings' ? 'pt-5 pb-8' : 'pt-4 pb-2 md:pb-6'
        }`}
      >
        {activeTab === 'settings' ? (
          <div className="space-y-4">
            <h1 className="font-display text-2xl sm:text-[30px] sm:leading-[38px] font-bold tracking-tight text-ink">
              Pengaturan & Privasi
            </h1>
            <Suspense fallback={<ListLoadingSkeleton count={3} />}>
              <SettingsAndPrivacy
                settings={settings}
                ideas={ideas}
                userEmail={user.email ?? null}
                avatarUrl={userAvatarUrl}
                aiQuota={aiQuota}
                isOnline={isOnline}
                pendingSyncCount={pendingSyncCount}
                onFlushSync={handleFlushSync}
                onSignOut={handleSignOut}
                onDeleteAccount={handleDeleteAccount}
                onUpdateSettings={handleUpdateSettings}
                onImportJson={handleImportJson}
                onRestoreSeeds={handleRestoreSeeds}
                onOpenGuide={() => setShowOnboarding(true)}
              />
            </Suspense>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* Left / Primary Column */}
            <div
              className={`lg:col-span-6 min-h-[calc(100dvh-4.75rem)] lg:min-h-[calc(100dvh-7rem)] flex flex-col justify-between gap-4 ${
                selectedIdea ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="flex-1 flex flex-col">
                {activeTab === 'capture' && (
                  <div className="flex-1 flex flex-col items-center justify-center text-center px-2 py-6">
                    <div className="space-y-1.5">
                      <h1 className="font-display text-2xl sm:text-[30px] sm:leading-[38px] font-bold tracking-tight text-ink">
                        {isLoading
                          ? `Halo, ${displayName}`
                          : rootIdeas.length === 0
                            ? `Selamat datang, ${displayName}`
                            : `Selamat datang kembali, ${displayName}`}
                      </h1>
                      <p className="text-base sm:text-lg text-ink-muted">
                        {!isLoading && rootIdeas.length === 0
                          ? 'Setiap ide layak diselamatkan.'
                          : 'Apa yang terlintas saat ini?'}
                      </p>
                    </div>
                  </div>
                )}

                {activeTab === 'explore' && (
                  <section aria-label="Jelajah ide" className="space-y-4 pb-20 md:pb-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari isi ide atau nama tempat…"
                      className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-surface border border-line text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-brand"
                    />
                  </div>

                  {/* Sort Tabs: Terbaru | Terlama */}
                  <div
                    role="tablist"
                    aria-label="Urutkan catatan"
                    className="flex items-center gap-1 p-1 rounded-xl bg-subtle border border-line"
                  >
                    {(
                      [
                        { key: 'newest', label: 'Terbaru' },
                        { key: 'oldest', label: 'Terlama' },
                      ] as { key: ExploreSort; label: string }[]
                    ).map((tab) => (
                      <button
                        key={tab.key}
                        role="tab"
                        aria-selected={exploreSort === tab.key}
                        type="button"
                        onClick={() => setExploreSort(tab.key)}
                        className={`flex-1 min-h-[40px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          exploreSort === tab.key
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {isLoading ? (
                    <ListLoadingSkeleton count={4} />
                  ) : filteredExploreIdeas.length === 0 ? (
                    <div className="rounded-2xl bg-surface border border-line p-8 text-center">
                      <p className="text-sm text-ink-muted">
                        {searchQuery.trim()
                          ? 'Tidak ada catatan yang cocok dengan pencarian Anda.'
                          : 'Belum ada catatan pada kategori ini.'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-line/60">
                      {filteredExploreIdeas.map((idea) => {
                        const targetId = idea.parentId ?? idea.id;
                        const isSelected = selectedIdeaId === targetId || selectedIdeaId === idea.id;
                        return (
                          <button
                            key={idea.id}
                            type="button"
                            onClick={() => handleSelectIdea(targetId)}
                            className={`w-full text-left px-3 py-3.5 rounded-xl flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                              isSelected ? 'bg-tint/70 text-ink' : 'hover:bg-surface/80 text-ink'
                            }`}
                          >
                            <span className="text-[15px] leading-snug font-medium truncate">
                              {extractIdeaTitle(idea.content)}
                            </span>
                            {idea.aiSummary && (
                              <span
                                title="Sudah ada ringkasan"
                                aria-label="Sudah ada ringkasan"
                                className="inline-flex items-center text-accent-text shrink-0"
                              >
                                <BadgeCheck className="w-4 h-4" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  </section>
                )}
              </div>

              {/* Bottom Thumb-Zone Pill Composer (only on Catat) */}
              {activeTab === 'capture' && (
                <section
                  aria-label="Catat ide baru"
                  className={`sticky z-20 pt-2 transition-all ${
                    isComposerFocused
                      ? 'bottom-[max(0.5rem,env(safe-area-inset-bottom))]'
                      : 'bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-4'
                  }`}
                >
                  <CaptureComposer
                    variant="pill"
                    inputRef={mainInputRef}
                    gpsEnabled={settings.gpsEnabled}
                    geoStatus={geoStatus}
                    onWarmLocation={() => void warmLocation()}
                    onFocusChange={setIsComposerFocused}
                    onSave={(payload) => createAndSaveIdea(null, payload)}
                  />
                </section>
              )}
            </div>

            {/* Right / Detail & Thought Tree Column */}
            <div
              ref={detailPanelRef}
              className={`lg:col-span-6 lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-96px)] lg:overflow-y-auto lg:pr-1 ${
                selectedIdea ? 'block' : 'hidden lg:block'
              }`}
            >
              {selectedIdea ? (
                (() => {
                  const idx = orderedNavIds.indexOf(selectedIdea.id);
                  const prevId = idx > 0 ? orderedNavIds[idx - 1] : null;
                  const nextId =
                    idx >= 0 && idx < orderedNavIds.length - 1 ? orderedNavIds[idx + 1] : null;
                  return (
                    <Suspense fallback={<IdeaCardSkeleton />}>
                      <IdeaDetailTree
                        ideas={ideas}
                        selectedIdea={selectedIdea}
                        isOnline={isOnline}
                        aiQuota={aiQuota}
                        gpsEnabled={settings.gpsEnabled}
                        geoStatus={geoStatus}
                        navInfo={
                          idx >= 0
                            ? {
                                index: idx,
                                total: orderedNavIds.length,
                                onPrev: prevId ? () => handleSelectIdea(prevId) : null,
                                onNext: nextId ? () => handleSelectIdea(nextId) : null,
                              }
                            : undefined
                        }
                        onWarmLocation={() => void warmLocation()}
                        onComposerFocusChange={setIsComposerFocused}
                        onSelectIdea={handleSelectIdea}
                        onBack={handleCloseDetail}
                        onAddChildIdea={(parentId, payload) => createAndSaveIdea(parentId, payload)}
                        onUpdateContent={handleUpdateContent}
                        onUpdatePlaceLabel={handleUpdatePlaceLabel}
                        onDeleteCascade={handleDeleteCascade}
                        onSummarizeIdea={handleSummarizeIdea}
                        onClearSummary={handleClearSummary}
                      />
                    </Suspense>
                  );
                })()
              ) : (
                <div className="rounded-2xl bg-surface border border-line p-8 text-center space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-tint text-brand-text flex items-center justify-center mx-auto">
                    <GitBranch className="w-5 h-5" />
                  </div>
                  <h2 className="font-display text-lg font-bold text-ink">
                    Setiap ide layak diselamatkan.
                  </h2>
                  <p className="text-sm text-ink-muted max-w-sm mx-auto leading-relaxed">
                    Pilih salah satu ide di samping untuk melihat detail waktu, lokasi, ringkasan, dan menambahkan pemikiran turunan.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Subtle Copyright Footnote (only on Pengaturan) */}
      {activeTab === 'settings' && (
        <footer className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-24 md:pb-8 text-center text-[13px] leading-[18px] text-ink-muted">
          <p>© {new Date().getFullYear()} Amanlintas · Setiap ide layak diselamatkan.</p>
        </footer>
      )}

      {/* Feedback Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-pill bg-brand text-brand-fg border border-line text-xs sm:text-sm font-medium shadow-sm whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4 text-accent dark:text-brand-fg shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* New-User Quiet Onboarding Modal */}
      <OnboardingModal
        open={showOnboarding}
        onClose={handleCloseOnboarding}
        onStartCapture={handleStartCaptureFromOnboarding}
      />

      {/* Mobile Bottom Navigation (auto-hides while typing in composer) */}
      {!((activeTab === 'capture' || activeTab === 'explore') && isComposerFocused) && (
        <FloatingDockNav
          items={navItems}
          activeId={activeTab}
          onSelect={(tab) => {
            setActiveTab(tab);
            if (tab === 'settings' || tab === 'capture') {
              setSelectedIdeaId(null);
            }
          }}
        />
      )}
    </div>
  );
}
