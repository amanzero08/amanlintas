import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Feather,
  Plus,
  Search,
  Settings,
  Sun,
  Moon,
  WifiOff,
  CheckCircle2,
  GitBranch,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { BrandMark, BrandWordmark } from './components/BrandMark';
import { CaptureComposer } from './components/CaptureComposer';
import { FloatingDockNav } from './components/FloatingDockNav';
import { IdeaCard } from './components/IdeaCard';
import { IdeaDetailTree } from './components/IdeaDetailTree';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsAndPrivacy } from './components/SettingsAndPrivacy';
import { AppBootSkeleton, IdeaCardSkeleton, ListLoadingSkeleton } from './components/Skeleton';
import { UserAvatar } from './components/UserAvatar';
import { useAuth } from './hooks/useAuth';
import { reverseGeocode, useGeolocation } from './hooks/useGeolocation';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  countAllDescendants,
  flattenDescendantsForSummary,
  getIdeaActivityInfo,
} from './lib/ideaTree';
import { fetchAiQuota, requestIdeaSummary, SummarizeApiError } from './lib/summarizeApi';
import {
  applyThemePreference,
  clearLocalIdeas,
  deleteIdeaCascade,
  importIdeas,
  loadIdeas,
  loadSettings,
  replaceLocalIdeas,
  restoreSampleSeedIdeas,
  saveIdea,
  saveSettings,
  seedInitialIdeasIfFirstRun,
  updateIdeaFields,
} from './lib/storage';
import {
  deleteCloudIdeaCascade,
  fetchCloudIdeas,
  fetchCloudSettings,
  normalizeIdeaUuids,
  updateCloudIdeaFields,
  upsertCloudIdeas,
  upsertCloudSettings,
} from './lib/supabaseSync';
import type { AiQuotaInfo, AppSettings, GeoFix, Idea, IdeaSource } from './types/idea';

type ActiveTab = 'capture' | 'explore' | 'settings';
type SourceFilter = 'all' | 'text' | 'voice' | 'branched';
type ExploreSortOrder = 'newest' | 'edited';

export default function App() {
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTab, setActiveTab] = useState<ActiveTab>('capture');
  const [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [exploreSort, setExploreSort] = useState<ExploreSortOrder>('newest');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showScrollFab, setShowScrollFab] = useState(false);
  const [aiQuota, setAiQuota] = useState<AiQuotaInfo | null>(null);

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

  useEffect(() => {
    if (!user) {
      setIdeas([]);
      setSelectedIdeaId(null);
      setIsLoading(false);
      return;
    }

    let active = true;
    setIsLoading(true);

    const syncUserWorkspace = async () => {
      try {
        const rawLocal = await loadIdeas();
        const { normalized: localIdeas, changed } = normalizeIdeaUuids(rawLocal);
        if (changed) {
          await replaceLocalIdeas(localIdeas);
        }

        if (active && localIdeas.length > 0) {
          setIdeas(localIdeas);
        }

        if (!navigator.onLine) {
          const offlineReady = await seedInitialIdeasIfFirstRun(localIdeas);
          if (active) {
            setIdeas(offlineReady);
            setIsLoading(false);
          }
          return;
        }

        const [cloudIdeas, cloudSettings, quota] = await Promise.all([
          fetchCloudIdeas(user.id),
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

        if (cloudIdeas === null) {
          const fallbackReady = await seedInitialIdeasIfFirstRun(localIdeas);
          if (active) {
            setIdeas(fallbackReady);
            setIsLoading(false);
          }
          return;
        }

        if (cloudIdeas.length === 0) {
          const readyIdeas = await seedInitialIdeasIfFirstRun(localIdeas);
          if (readyIdeas.length > 0) {
            void upsertCloudIdeas(user.id, readyIdeas);
          }
          if (active) {
            setIdeas(readyIdeas);
            setIsLoading(false);
          }
          return;
        }

        const cloudIds = new Set(cloudIdeas.map((item) => item.id));
        const localOnly = localIdeas.filter((item) => !cloudIds.has(item.id));
        if (localOnly.length > 0) {
          void upsertCloudIdeas(user.id, localOnly);
        }

        const merged = [...localOnly, ...cloudIdeas].sort(
          (a, b) => new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime()
        );
        await replaceLocalIdeas(merged);
        if (active) {
          setIdeas(merged);
          setIsLoading(false);
        }
      } catch {
        if (active) setIsLoading(false);
      }
    };

    void syncUserWorkspace();

    const userAvatarUrl =
      typeof user.user_metadata?.avatar_url === 'string' ? user.user_metadata.avatar_url : null;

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
    const onScroll = () => {
      setShowScrollFab(window.scrollY > 180);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
    setSelectedIdeaId(null);
    setIdeas([]);
    setAiQuota(null);
    await clearLocalIdeas();
    await signOut();
  }, [signOut]);

  const handleQuickThemeToggle = () => {
    const isCurrentlyDark = document.documentElement.classList.contains('dark');
    handleUpdateSettings({
      ...settings,
      theme: isCurrentlyDark ? 'light' : 'dark',
    });
  };

  const enrichPlaceInBackground = useCallback(
    async (ideaId: string, lat: number, lng: number) => {
      if (!settings.reverseGeocodeEnabled || !navigator.onLine) return;
      const label = await reverseGeocode(lat, lng);
      if (!label) return;
      const updated = await updateIdeaFields(ideaId, { placeLabel: label });
      if (updated) {
        setIdeas((prev) => prev.map((item) => (item.id === ideaId ? updated : item)));
        if (user) {
          void updateCloudIdeaFields(user.id, ideaId, { placeLabel: label });
        }
      }
    },
    [settings.reverseGeocodeEnabled, user]
  );

  const createAndSaveIdea = useCallback(
    async (parentId: string | null, payload: { content: string; source: IdeaSource }) => {
      const nowIso = new Date().toISOString();
      const immediateFix = getImmediateFix();

      const newIdea: Idea = {
        id: crypto.randomUUID(),
        parentId,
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
      if (user) {
        void upsertCloudIdeas(user.id, [newIdea]);
      }

      if (!navigator.onLine) {
        showToast('Tidak ada koneksi. Ide Anda tetap tersimpan aman di perangkat.');
      } else if (settings.gpsEnabled && (geoStatus === 'denied' || geoStatus === 'unavailable')) {
        showToast('Tidak masalah. Ide Anda tetap tersimpan, hanya tanpa lokasi.');
      } else {
        showToast('Tersimpan. Ide Anda aman.');
      }

      if (immediateFix) {
        void enrichPlaceInBackground(newIdea.id, immediateFix.lat, immediateFix.lng);
        return;
      }

      if (settings.gpsEnabled && geoStatus !== 'denied') {
        const pendingFix: Promise<GeoFix | null> =
          inflightPromiseRef.current ?? warmLocation();
        void pendingFix.then(async (fix) => {
          if (!fix) return;
          const patched = await updateIdeaFields(newIdea.id, {
            lat: fix.lat,
            lng: fix.lng,
            accuracyM: fix.accuracyM,
          });
          if (patched) {
            setIdeas((prev) => prev.map((item) => (item.id === newIdea.id ? patched : item)));
            if (user) {
              void updateCloudIdeaFields(user.id, newIdea.id, {
                lat: fix.lat,
                lng: fix.lng,
                accuracyM: fix.accuracyM,
              });
            }
            void enrichPlaceInBackground(newIdea.id, fix.lat, fix.lng);
          }
        });
      }
    },
    [
      enrichPlaceInBackground,
      geoStatus,
      getImmediateFix,
      inflightPromiseRef,
      settings.gpsEnabled,
      showToast,
      user,
      warmLocation,
    ]
  );

  const handleUpdateContent = useCallback(async (id: string, content: string) => {
    const updatedAt = new Date().toISOString();
    const updated = await updateIdeaFields(id, { content, updatedAt });
    if (updated) {
      setIdeas((prev) => prev.map((item) => (item.id === id ? updated : item)));
      if (user) {
        void updateCloudIdeaFields(user.id, id, { content, updatedAt });
      }
      showToast('Perubahan disimpan.');
    }
  }, [showToast, user]);

  const handleUpdatePlaceLabel = useCallback(async (id: string, placeLabel: string | null) => {
    const updatedAt = new Date().toISOString();
    const updated = await updateIdeaFields(id, { placeLabel, updatedAt });
    if (updated) {
      setIdeas((prev) => prev.map((item) => (item.id === id ? updated : item)));
      if (user) {
        void updateCloudIdeaFields(user.id, id, { placeLabel, updatedAt });
      }
      showToast('Nama tempat diperbarui.');
    }
  }, [showToast, user]);

  const handleDeleteCascade = useCallback(
    async (id: string) => {
      const deletedIds = await deleteIdeaCascade(id);
      const deletedSet = new Set(deletedIds);
      setIdeas((prev) => prev.filter((item) => !deletedSet.has(item.id)));
      setSelectedIdeaId((prevSelected) =>
        prevSelected && deletedSet.has(prevSelected) ? null : prevSelected
      );
      if (user) {
        void deleteCloudIdeaCascade(user.id, deletedIds);
      }
      showToast('Catatan dihapus.');
    },
    [showToast, user]
  );

  const handleImportJson = useCallback(async (rawItems: unknown[]) => {
    const count = await importIdeas(rawItems);
    const refreshed = await loadIdeas();
    const { normalized, changed } = normalizeIdeaUuids(refreshed);
    if (changed) {
      await replaceLocalIdeas(normalized);
    }
    setIdeas(normalized);
    if (user && normalized.length > 0) {
      void upsertCloudIdeas(user.id, normalized);
    }
    return count;
  }, [user]);

  const handleRestoreSeeds = useCallback(async () => {
    const refreshed = await restoreSampleSeedIdeas();
    setIdeas(refreshed);
    if (user && refreshed.length > 0) {
      void upsertCloudIdeas(user.id, refreshed);
    }
    showToast('Catatan contoh dimuat.');
  }, [showToast, user]);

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
          if (user) {
            void updateCloudIdeaFields(user.id, id, { aiSummary, updatedAt });
          }
          showToast('Ringkasan ide tersimpan.');
        }
      } catch (err) {
        if (err instanceof SummarizeApiError && err.quota) {
          setAiQuota(err.quota);
        }
        throw err;
      }
    },
    [ideas, showToast, user]
  );

  const handleClearSummary = useCallback(async (id: string) => {
    const updated = await updateIdeaFields(id, { aiSummary: null });
    if (updated) {
      setIdeas((prev) => prev.map((item) => (item.id === id ? updated : item)));
      if (user) {
        void updateCloudIdeaFields(user.id, id, { aiSummary: null });
      }
    }
  }, [user]);

  const rootIdeas = useMemo(() => {
    return ideas
      .filter((item) => item.parentId === null)
      .sort((a, b) => new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime());
  }, [ideas]);

  const branchCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const root of rootIdeas) {
      map.set(root.id, countAllDescendants(ideas, root.id));
    }
    return map;
  }, [ideas, rootIdeas]);

  const activityMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getIdeaActivityInfo>>();
    for (const item of ideas) {
      map.set(item.id, getIdeaActivityInfo(ideas, item.id));
    }
    return map;
  }, [ideas]);

  const filteredExploreIdeas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ideas
      .filter((item) => {
        if (!q && item.parentId !== null && sourceFilter !== 'branched') {
          return false;
        }
        if (sourceFilter === 'text' && item.source !== 'text') return false;
        if (sourceFilter === 'voice' && item.source !== 'voice') return false;
        if (sourceFilter === 'branched') {
          if (item.parentId !== null) return false;
          if (countAllDescendants(ideas, item.id) === 0) return false;
        }
        if (q) {
          const matchContent = item.content.toLowerCase().includes(q);
          const matchPlace = item.placeLabel?.toLowerCase().includes(q) ?? false;
          return matchContent || matchPlace;
        }
        return true;
      })
      .sort((a, b) => {
        if (exploreSort === 'edited') {
          const actA = activityMap.get(a.id)?.lastActivityMs ?? Date.parse(a.capturedAt);
          const actB = activityMap.get(b.id)?.lastActivityMs ?? Date.parse(b.capturedAt);
          return actB - actA;
        }
        return new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime();
      });
  }, [activityMap, exploreSort, ideas, searchQuery, sourceFilter]);

  const selectedIdea = useMemo(
    () => ideas.find((item) => item.id === selectedIdeaId) ?? null,
    [ideas, selectedIdeaId]
  );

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

  const handleJumpToQuickCapture = () => {
    setSelectedIdeaId(null);
    setActiveTab('capture');
    window.setTimeout(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      mainInputRef.current?.focus();
    }, 60);
  };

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

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Sticky Top Header (58px height, adheres to 3-zone contract & 15% mobile cap) */}
      <header className="sticky top-0 z-30 h-[58px] bg-canvas/90 backdrop-blur-md border-b border-line">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Title + Tagline */}
          <button
            type="button"
            onClick={() => {
              setSelectedIdeaId(null);
              setActiveTab('capture');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
          >
            <BrandMark className="w-8 h-8 shrink-0" />
            <span className="flex flex-col items-start text-left">
              <BrandWordmark />
              <span className="text-[10px] sm:text-[11px] font-medium text-ink-muted leading-tight">
                Setiap ide layak diselamatkan.
              </span>
            </span>
          </button>

          {/* Zone 2: Desktop Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Navigasi utama">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              const userAvatarUrl =
                typeof user.user_metadata?.avatar_url === 'string' ? user.user_metadata.avatar_url : null;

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

          {/* Zone 3: Contextual Actions + Theme Switch + User Avatar */}
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={handleQuickThemeToggle}
              aria-label="Ubah tema terang atau gelap"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-ink-soft hover:bg-subtle transition-colors cursor-pointer"
            >
              <Sun className="w-4 h-4 hidden dark:block" />
              <Moon className="w-4 h-4 block dark:hidden" />
            </button>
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
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-8">
        {activeTab === 'settings' ? (
          <div className="space-y-4">
            <h1 className="font-display text-2xl sm:text-[30px] sm:leading-[38px] font-bold tracking-tight text-ink">
              Pengaturan & Privasi
            </h1>
            <SettingsAndPrivacy
              settings={settings}
              ideas={ideas}
              userEmail={user.email ?? null}
              avatarUrl={userAvatarUrl}
              aiQuota={aiQuota}
              onSignOut={handleSignOut}
              onUpdateSettings={handleUpdateSettings}
              onImportJson={handleImportJson}
              onRestoreSeeds={handleRestoreSeeds}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* Left / Primary Column */}
            <div
              className={`lg:col-span-6 space-y-6 ${selectedIdea ? 'hidden lg:block' : 'block'
                }`}
            >
              {activeTab === 'capture' && (
                <>
                  {/* Immediate Capture Composer (zero-menu entry) */}
                  <section aria-label="Catat ide baru">
                    <CaptureComposer
                      inputRef={mainInputRef}
                      gpsEnabled={settings.gpsEnabled}
                      geoStatus={geoStatus}
                      onWarmLocation={() => void warmLocation()}
                      onSave={(payload) => createAndSaveIdea(null, payload)}
                    />
                  </section>

                  {/* Latest Recorded Idea (1 focused card) */}
                  <section aria-labelledby="recent-ideas-heading" className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <h2
                        id="recent-ideas-heading"
                        className="font-display text-xs font-bold tracking-wider uppercase text-ink-muted"
                      >
                        Terakhir dicatat
                      </h2>
                      {rootIdeas.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedIdeaId(null);
                            setActiveTab('explore');
                          }}
                          className="text-xs font-medium text-brand-text hover:underline cursor-pointer py-1"
                        >
                          Lihat semua ({rootIdeas.length}) →
                        </button>
                      )}
                    </div>

                    {isLoading ? (
                      <IdeaCardSkeleton />
                    ) : rootIdeas.length === 0 ? (
                      <div className="rounded-2xl bg-surface border border-line p-8 text-center space-y-2">
                        <p className="text-sm text-ink-soft leading-relaxed">
                          Belum ada ide. Ide pertama Anda ada di ujung jari.
                        </p>
                      </div>
                    ) : (
                      <IdeaCard
                        idea={rootIdeas[0]}
                        branchCount={branchCounts.get(rootIdeas[0].id) ?? 0}
                        isSelected={selectedIdeaId === rootIdeas[0].id}
                        onSelect={handleSelectIdea}
                      />
                    )}
                  </section>
                </>
              )}

              {activeTab === 'explore' && (
                <section aria-label="Jelajah ide" className="space-y-4">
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

                  {/* Interactive Filter Tabs */}
                  <div
                    role="tablist"
                    aria-label="Filter jenis ide"
                    className="flex items-center gap-1 p-1 rounded-xl bg-subtle border border-line overflow-x-auto"
                  >
                    {(
                      [
                        { key: 'all', label: 'Semua' },
                        { key: 'text', label: 'Teks' },
                        { key: 'voice', label: 'Suara' },
                        { key: 'branched', label: 'Bercabang' },
                      ] as { key: SourceFilter; label: string }[]
                    ).map((tab) => (
                      <button
                        key={tab.key}
                        role="tab"
                        aria-selected={sourceFilter === tab.key}
                        type="button"
                        onClick={() => setSourceFilter(tab.key)}
                        className={`flex-1 min-h-[40px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${sourceFilter === tab.key
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                          }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Sort Order Bar */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-ink-muted font-mono">
                      {filteredExploreIdeas.length} catatan
                    </span>
                    <div
                      role="group"
                      aria-label="Urutkan catatan"
                      className="inline-flex items-center gap-1 p-0.5 rounded-pill bg-subtle border border-line"
                    >
                      {(
                        [
                          { key: 'newest', label: 'Terbaru' },
                          { key: 'edited', label: 'Terakhir disunting' },
                        ] as { key: ExploreSortOrder; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          aria-pressed={exploreSort === opt.key}
                          onClick={() => setExploreSort(opt.key)}
                          className={`min-h-[32px] px-3 rounded-pill text-[11px] font-medium transition-colors cursor-pointer ${
                            exploreSort === opt.key
                              ? 'bg-surface text-ink shadow-xs'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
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
                    <div className="space-y-3">
                      {filteredExploreIdeas.map((idea) => {
                        const activity = activityMap.get(idea.id);
                        return (
                          <div key={idea.id} className="space-y-1">
                            {idea.parentId && (
                              <p className="text-[11px] font-medium text-brand-text px-1">
                                Pemikiran turunan
                              </p>
                            )}
                            <IdeaCard
                              idea={idea}
                              branchCount={countAllDescendants(ideas, idea.id)}
                              editedAt={activity?.wasEdited ? activity.lastActivityIso : null}
                              isSelected={selectedIdeaId === idea.id}
                              onSelect={handleSelectIdea}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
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
                <IdeaDetailTree
                  ideas={ideas}
                  selectedIdea={selectedIdea}
                  isOnline={isOnline}
                  aiQuota={aiQuota}
                  gpsEnabled={settings.gpsEnabled}
                  geoStatus={geoStatus}
                  onWarmLocation={() => void warmLocation()}
                  onSelectIdea={handleSelectIdea}
                  onBack={handleCloseDetail}
                  onAddChildIdea={(parentId, payload) => createAndSaveIdea(parentId, payload)}
                  onUpdateContent={handleUpdateContent}
                  onUpdatePlaceLabel={handleUpdatePlaceLabel}
                  onDeleteCascade={handleDeleteCascade}
                  onSummarizeIdea={handleSummarizeIdea}
                  onClearSummary={handleClearSummary}
                />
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

      {/* Subtle Copyright Footnote */}
      <footer className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-24 md:pb-8 text-center text-[13px] leading-[18px] text-ink-muted">
        <p>© {new Date().getFullYear()} Amanlintas · Setiap ide layak diselamatkan.</p>
      </footer>

      {/* Thumb-Zone Floating Action Button on Mobile */}
      {activeTab !== 'settings' && selectedIdea === null && (showScrollFab || activeTab !== 'capture') && (
        <button
          type="button"
          onClick={handleJumpToQuickCapture}
          aria-label="Catat ide baru"
          className="md:hidden fixed bottom-24 right-4 z-40 h-13 w-13 rounded-full bg-brand hover:bg-brand-hover text-brand-fg border border-line shadow-sm flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
        >
          <Plus className="w-6 h-6" />
        </button>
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

      {/* Mobile Floating Dock / Navbar Pill */}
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
    </div>
  );
}
