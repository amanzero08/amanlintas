import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseAccessToken } from '../lib/supabase';
import type { GeoFix } from '../types/idea';

export type GeoStatus = 'idle' | 'capturing' | 'ready' | 'denied' | 'unavailable';

const FRESH_MS = 90_000;

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const token = await getSupabaseAccessToken();
    const url = `/api/reverse-geocode?lat=${encodeURIComponent(
      lat.toFixed(6)
    )}&lng=${encodeURIComponent(lng.toFixed(6))}`;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(url, {
      signal: controller.signal,
      headers,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { label?: string | null };
    return typeof data.label === 'string' && data.label.trim() ? data.label.trim() : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function useGeolocation(enabled: boolean) {
  const [status, setStatus] = useState<GeoStatus>(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return 'unavailable';
    }
    return 'idle';
  });
  const latestFixRef = useRef<GeoFix | null>(null);
  const inflightRef = useRef<Promise<GeoFix | null> | null>(null);

  useEffect(() => {
    if (!enabled) {
      setStatus(
        typeof navigator === 'undefined' || !('geolocation' in navigator) ? 'unavailable' : 'idle'
      );
    }
  }, [enabled]);

  const warmLocation = useCallback((force = false): Promise<GeoFix | null> => {
    if (!enabled && !force) {
      return Promise.resolve(null);
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unavailable');
      return Promise.resolve(null);
    }

    const now = Date.now();
    if (latestFixRef.current && now - latestFixRef.current.capturedAtMs < FRESH_MS) {
      setStatus('ready');
      return Promise.resolve(latestFixRef.current);
    }

    if (inflightRef.current) {
      return inflightRef.current;
    }

    setStatus('capturing');

    const promise = new Promise<GeoFix | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const fix: GeoFix = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
            capturedAtMs: Date.now(),
          };
          latestFixRef.current = fix;
          inflightRef.current = null;
          setStatus('ready');
          resolve(fix);
        },
        (err) => {
          inflightRef.current = null;
          if (err.code === err.PERMISSION_DENIED) {
            setStatus('denied');
          } else {
            setStatus('unavailable');
          }
          resolve(null);
        },
        {
          enableHighAccuracy: true,
          timeout: 8000,
          maximumAge: 60000,
        }
      );
    });

    inflightRef.current = promise;
    return promise;
  }, [enabled]);

  const getImmediateFix = useCallback((force = false): GeoFix | null => {
    if (!enabled && !force) return null;
    const fix = latestFixRef.current;
    if (fix && Date.now() - fix.capturedAtMs < FRESH_MS * 2) {
      return fix;
    }
    return null;
  }, [enabled]);

  return {
    status,
    warmLocation,
    getImmediateFix,
    inflightPromiseRef: inflightRef,
  };
}
