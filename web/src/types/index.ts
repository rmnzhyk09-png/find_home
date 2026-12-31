export interface Apartment {
  id?: string;
  source: string;
  /** null — комнатность не указана в источнике; 0 — студия */
  rooms: number | null;
  district: string;
  address: string;
  price: number;
  /** 0 — площадь не указана в источнике */
  area: number;
  /** 0 — этаж не указан в источнике */
  floor: number;
  /** 0 — этажность не указана в источнике */
  totalFloors: number;
  description: string;
  features: string[];
  url: string;
  /** Для M2.ru: верхняя граница диапазона площадей из карточки ЖК */
  areaMax?: number | null;
  pricePerMeter?: number;
  images?: string[];
  sourceId?: string;
  publishedAt?: string | null;
  updatedAt?: string | null;
  isOwner?: boolean;
  verified?: boolean;
  lat?: number | null;
  lon?: number | null;
  jk?: string;
  subway?: string;
}

export interface SearchFilters {
  city?: string;
  rooms?: number | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  minArea?: number | null;
  maxArea?: number | null;
  district?: string | null;
  excludeDistrict?: string | null;
  keywords?: string[];
}

export interface SearchResponse {
  items: Apartment[];
  sources: Record<string, { ok: boolean; count: number; error?: string }>;
  count: number;
  city: string;
  filters: SearchFilters;
  fetchedAt: string;
  cached?: boolean;
}

export interface ChatMessage {
  id: string;
  text: string;
  fromUser: boolean;
  timestamp: Date;
  apartments?: Apartment[];
  totalCount?: number;
  filters?: SearchFilters;
  isLoading?: boolean;
}

export interface ChatResponse {
  response: string;
  filters: SearchFilters;
  items: Apartment[];
  totalCount: number;
  sources: Record<string, { ok: boolean; count: number; error?: string }>;
  fetchedAt: string;
  cached?: boolean;
}

export interface FavoriteItem {
  id: string;
  apartment: Apartment;
  addedAt: Date;
}

export interface HistoryItem {
  id: string;
  query: string;
  filters: SearchFilters;
  count: number;
  timestamp: Date;
}

export type ViewMode = 'chat' | 'catalog' | 'favorites' | 'history';

export interface AppState {
  viewMode: ViewMode;
  theme: 'light' | 'dark' | 'system';
}