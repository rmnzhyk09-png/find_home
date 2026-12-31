import type { SearchFilters, SearchResponse, ChatResponse } from '@/types';

const API_BASE = '/api';

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
    ...options,
  });
  
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(error.error || `HTTP ${res.status}`);
  }
  
  return res.json();
}

export const api = {
  async search(filters: SearchFilters): Promise<SearchResponse> {
    const params = new URLSearchParams();
    if (filters.city) params.set('city', filters.city);
    if (filters.rooms !== null && filters.rooms !== undefined) params.set('rooms', String(filters.rooms));
    if (filters.minPrice != null) params.set('minPrice', String(filters.minPrice));
    if (filters.maxPrice != null) params.set('maxPrice', String(filters.maxPrice));
    if (filters.minArea != null) params.set('minArea', String(filters.minArea));
    if (filters.maxArea != null) params.set('maxArea', String(filters.maxArea));
    if (filters.district) params.set('district', filters.district);
    if (filters.keywords?.length) params.set('keywords', filters.keywords.join(','));
    
    return fetchJson<SearchResponse>(`${API_BASE}/search?${params.toString()}`);
  },

  async chat(message: string, city = 'novosibirsk'): Promise<ChatResponse> {
    return fetchJson<ChatResponse>(`${API_BASE}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message, city }),
    });
  },

  async getSources() {
    return fetchJson<{ sources: string[]; description: string }>(`${API_BASE}/sources`);
  },

  async health() {
    return fetchJson<{ status: string; timestamp: string }>(`${API_BASE}/health`);
  },
};

export function filtersToQueryString(filters: SearchFilters): string {
  const parts: string[] = [];
  if (filters.rooms === 0) parts.push('студию');
  else if (filters.rooms) parts.push(`${filters.rooms}-комнатную`);
  if (filters.maxPrice) parts.push(`до ${(filters.maxPrice / 1e6).toFixed(1)} млн`);
  if (filters.minPrice) parts.push(`от ${(filters.minPrice / 1e6).toFixed(1)} млн`);
  if (filters.district) parts.push(`в ${filters.district.toLowerCase()} районе`);
  if (filters.minArea || filters.maxArea) {
    const a = [];
    if (filters.minArea) a.push(`от ${filters.minArea} м²`);
    if (filters.maxArea) a.push(`до ${filters.maxArea} м²`);
    parts.push(a.join(' '));
  }
  if (filters.keywords?.length) parts.push(filters.keywords.join(', '));
  return parts.length ? parts.join(', ') : 'квартиру';
}

export function getSuggestions(input: string): string[] {
  const lower = input.toLowerCase();
  const suggestions = [
    '2-комнатную до 5 млн в Новосибирске',
    '3-комнатную в Заельцовском районе',
    'Студию до 3 млн без комиссии',
    'Новостройку с ипотекой',
    'Квартиру от 50 м² в центре',
    'Вторичку в Ленинском районе',
  ];
  
  return suggestions.filter(s => 
    s.toLowerCase().includes(lower) || lower.split(' ').some(w => s.toLowerCase().includes(w))
  ).slice(0, 4);
}