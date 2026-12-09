export type IdeaSource = 'text' | 'voice';

export interface IdeaSummary {
  ringkasan: string;
  poinKunci: string[];
  langkahBerikutnya: string;
  generatedAt: string;
}

export interface Idea {
  id: string;
  parentId: string | null;
  content: string;
  source: IdeaSource;
  capturedAt: string;
  createdAt: string;
  updatedAt?: string;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  placeLabel: string | null;
  aiSummary?: IdeaSummary | null;
}

export type ThemePreference = 'light' | 'dark' | 'system';

export type AvatarTone = 'indigo' | 'mint' | 'slate' | 'subtle' | 'success';

export interface AppSettings {
  gpsEnabled: boolean;
  reverseGeocodeEnabled: boolean;
  theme: ThemePreference;
  avatarTone?: AvatarTone;
}

export interface GeoFix {
  lat: number;
  lng: number;
  accuracyM: number | null;
  capturedAtMs: number;
}

export type PlanTier = 'free' | 'pro';

export interface AiQuotaInfo {
  plan: PlanTier;
  used: number;
  limit: number;
  remaining: number;
  periodYm: string;
}
