import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPrice(price: number): string {
  if (price >= 1e9) return `${(price / 1e9).toFixed(1)} млрд ₽`;
  if (price >= 1e6) return `${(price / 1e6).toFixed(1)} млн ₽`;
  if (price >= 1e3) return `${(price / 1e3).toFixed(0)} тыс ₽`;
  return `${price} ₽`;
}

export function formatPriceShort(price: number): string {
  if (price >= 1e6) return `${(price / 1e6).toFixed(1)}М ₽`;
  if (price >= 1e3) return `${(price / 1e3).toFixed(0)}К ₽`;
  return `${price} ₽`;
}

export function formatArea(area: number): string {
  if (!area || area <= 0) return '—';
  return `${area} м²`;
}

/** «5/9 этаж», «5 этаж» или пустая строка, если этаж/этажность неизвестны (0). */
export function formatFloor(floor?: number | null, totalFloors?: number | null): string {
  const f = floor || 0;
  const t = totalFloors || 0;
  if (f > 0 && t > 0) return `${f}/${t} этаж`;
  if (f > 0) return `${f} этаж`;
  if (t > 0) return `${t} эт. дом`;
  return '';
}

export function pluralVariants(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'вариант';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'варианта';
  return 'вариантов';
}

export function formatPricePerMeter(price: number, area: number): string {
  if (area <= 0) return '—';
  return formatPrice(Math.round(price / area)) + '/м²';
}

export function formatRooms(rooms?: number | null): string {
  if (rooms == null) return 'Комнатность не указана';
  if (rooms === 0) return 'Студия';
  return `${rooms}-комнатная`;
}

export function formatRoomsShort(rooms?: number | null): string {
  if (rooms == null) return '—';
  if (rooms === 0) return 'Студия';
  return `${rooms}-к`;
}

export function isRecentDate(value?: string | null, days = 7): boolean {
  if (!value) return false;
  const t = new Date(value).getTime();
  if (!Number.isFinite(t)) return false;
  const now = Date.now();
  return now - t <= days * 86400000 && t <= now + 86400000;
}

export function formatDateRu(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function getSourceColor(source: string): string {
  const colors: Record<string, string> = {
    'Дом.РФ': 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    'M2.ru': 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    'Циан': 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
    'ДомКлик': 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
    'Авито': 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400',
  };
  return colors[source] || 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300';
}

export function getSourceIcon(source: string): string {
  const icons: Record<string, string> = {
    'Дом.РФ': '🏛️',
    'M2.ru': '🏗️',
    'Циан': '🏠',
    'ДомКлик': '🔑',
    'Авито': '🏷️',
  };
  return icons[source] || '📍';
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return str.slice(0, length).trim() + '...';
}

export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  ms: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), ms);
  };
}

export function getRelativeTime(value: Date | string | number): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return 'только что';
  if (minutes < 60) return `${minutes} мин назад`;
  if (hours < 24) return `${hours} ч назад`;
  if (days < 7) return `${days} дн назад`;
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

export const RU_CITIES = [
  { value: 'novosibirsk', label: 'Новосибирск' },
  { value: 'moscow', label: 'Москва' },
  { value: 'spb', label: 'Санкт-Петербург' },
  { value: 'ekaterinburg', label: 'Екатеринбург' },
  { value: 'kazan', label: 'Казань' },
  { value: 'ufa', label: 'Уфа' },
  { value: 'krasnoyarsk', label: 'Красноярск' },
  { value: 'samara', label: 'Самара' },
  { value: 'omsk', label: 'Омск' },
  { value: 'chelyabinsk', label: 'Челябинск' },
  { value: 'perm', label: 'Пермь' },
  { value: 'voronezh', label: 'Воронеж' },
  { value: 'volgograd', label: 'Волгоград' },
  { value: 'saratov', label: 'Саратов' },
  { value: 'tyumen', label: 'Тюмень' },
  { value: 'nizhny-novgorod', label: 'Нижний Новгород' },
  { value: 'krasnodar', label: 'Краснодар' },
  { value: 'rostov-na-donu', label: 'Ростов-на-Дону' },
  { value: 'sochi', label: 'Сочи' },
  { value: 'irkutsk', label: 'Иркутск' },
  { value: 'vladivostok', label: 'Владивосток' },
  { value: 'tomsk', label: 'Томск' },
  { value: 'barnaul', label: 'Барнаул' },
  { value: 'kaliningrad', label: 'Калининград' },
  { value: 'tolyatti', label: 'Тольятти' },
  { value: 'izhevsk', label: 'Ижевск' },
  { value: 'ulyanovsk', label: 'Ульяновск' },
  { value: 'yaroslavl', label: 'Ярославль' },
  { value: 'orenburg', label: 'Оренбург' },
  { value: 'ryazan', label: 'Рязань' },
  { value: 'penza', label: 'Пенза' },
  { value: 'lipetsk', label: 'Липецк' },
  { value: 'kirov', label: 'Киров' },
  { value: 'tula', label: 'Тула' },
  { value: 'cheboksary', label: 'Чебоксары' },
  { value: 'kursk', label: 'Курск' },
  { value: 'ivanovo', label: 'Иваново' },
  { value: 'tver', label: 'Тверь' },
  { value: 'bryansk', label: 'Брянск' },
  { value: 'belgorod', label: 'Белгород' },
  { value: 'vladimir', label: 'Владимир' },
  { value: 'smolensk', label: 'Смоленск' },
  { value: 'kostroma', label: 'Кострома' },
  { value: 'pskov', label: 'Псков' },
  { value: 'vologda', label: 'Вологда' },
  { value: 'cherepovets', label: 'Череповец' },
  { value: 'taganrog', label: 'Таганрог' },
  { value: 'stavropol', label: 'Ставрополь' },
  { value: 'vladikavkaz', label: 'Владикавказ' },
  { value: 'kurgan', label: 'Курган' },
  { value: 'surgut', label: 'Сургут' },
  { value: 'yakutsk', label: 'Якутск' },
  { value: 'chita', label: 'Чита' },
  { value: 'blagoveshchensk', label: 'Благовещенск' },
  { value: 'nizhnevartovsk', label: 'Нижневартовск' },
  { value: 'khabarovsk', label: 'Хабаровск' },
  { value: 'yuzhno-sakhalinsk', label: 'Южно-Сахалинск' },
  { value: 'dzerzhinsk', label: 'Дзержинск' },
];

export const NSK_DISTRICTS = [
  'Заельцовский',
  'Октябрьский',
  'Ленинский',
  'Кировский',
  'Советский',
  'Первомайский',
  'Калининский',
  'Дзержинский',
  'Центр',
  'Академгородок',
];