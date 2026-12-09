import type { FlattenedBranch } from './ideaTree';
import { getSupabaseAccessToken } from './supabase';
import type { AiQuotaInfo, IdeaSummary } from '../types/idea';

export class SummarizeApiError extends Error {
  quota?: AiQuotaInfo;
  constructor(message: string, quota?: AiQuotaInfo) {
    super(message);
    this.quota = quota;
  }
}

export async function fetchAiQuota(): Promise<AiQuotaInfo | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  const token = await getSupabaseAccessToken();
  if (!token) return null;

  try {
    const response = await fetch('/api/ai-quota', {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<AiQuotaInfo>;
    if (typeof data.used !== 'number' || typeof data.limit !== 'number') return null;
    return {
      plan: data.plan === 'pro' ? 'pro' : 'free',
      used: data.used,
      limit: data.limit,
      remaining: typeof data.remaining === 'number' ? data.remaining : Math.max(data.limit - data.used, 0),
      periodYm: typeof data.periodYm === 'string' ? data.periodYm : '',
    };
  } catch {
    return null;
  }
}

export async function requestIdeaSummary(params: {
  ideaContent: string;
  placeLabel: string | null;
  capturedAt: string;
  branches: FlattenedBranch[];
}): Promise<{ summary: IdeaSummary; quota?: AiQuotaInfo }> {
  const token = await getSupabaseAccessToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch('/api/summarize-idea', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<IdeaSummary> & {
    error?: string;
    quota?: AiQuotaInfo;
  };

  if (!response.ok) {
    throw new SummarizeApiError(data.error || 'Gagal merangkum ide.', data.quota);
  }

  if (!data.ringkasan || !Array.isArray(data.poinKunci) || !data.langkahBerikutnya) {
    throw new SummarizeApiError('Format ringkasan tidak lengkap.', data.quota);
  }

  return {
    summary: {
      ringkasan: data.ringkasan,
      poinKunci: data.poinKunci,
      langkahBerikutnya: data.langkahBerikutnya,
      generatedAt: data.generatedAt || new Date().toISOString(),
    },
    quota: data.quota,
  };
}
