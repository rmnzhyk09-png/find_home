import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { Grid, List, X, ShieldCheck, TrendingDown } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ApartmentCard, ApartmentSkeleton } from '@/components/apartment/ApartmentCard';
import { cn, formatPrice, pluralVariants } from '@/lib/utils';
import type { Apartment, SearchFilters } from '@/types';

type ViewMode = 'grid' | 'list';
type SortMode = 'relevance' | 'price_asc' | 'price_desc' | 'ppm_asc' | 'area_asc' | 'area_desc' | 'newest';

const PAGE_SIZE = 12;

interface ResultsGridProps {
  apartments: Apartment[];
  isLoading: boolean;
  filters: SearchFilters;
  onOpenModal: (apartment: Apartment) => void;
  onToggleFavorite: (apartment: Apartment) => void;
  isFavorite: (url: string) => boolean;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}

function pricePerMeterOf(a: Apartment): number {
  return a.pricePerMeter || (a.area > 0 ? a.price / a.area : 0);
}

function timestampOf(a: Apartment): number {
  const t = new Date(a.updatedAt || a.publishedAt || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

function pageNumbers(current: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>([1, total, current, current - 1, current + 1]);
  const list = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (i > 0 && p - list[i - 1] > 1) out.push('…');
    out.push(p);
  }
  return out;
}

export function ResultsGrid({
  apartments,
  isLoading,
  filters,
  onOpenModal,
  onToggleFavorite,
  isFavorite,
  viewMode,
  onViewModeChange,
  hasActiveFilters,
  onResetFilters,
}: ResultsGridProps) {
  const [sortBy, setSortBy] = useState<SortMode>('relevance');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const sourceList = useMemo(
    () => [...new Set(apartments.map((a) => a.source).filter(Boolean))],
    [apartments]
  );

  // Если выбранный источник пропал из выдачи — сбрасываем фильтр
  useEffect(() => {
    if (sourceFilter !== 'all' && !sourceList.includes(sourceFilter)) setSourceFilter('all');
  }, [sourceList, sourceFilter]);

  const baseList = useMemo(
    () => apartments.filter((a) => sourceFilter === 'all' || a.source === sourceFilter),
    [apartments, sourceFilter]
  );

  // Медиана цены за м² по всей выборке — ориентир «выгоднее рынка»
  const medianPpm = useMemo(() => {
    const vals = apartments
      .map(pricePerMeterOf)
      .filter((v) => Number.isFinite(v) && v > 0)
      .sort((a, b) => a - b);
    if (vals.length < 3) return 0;
    const mid = Math.floor(vals.length / 2);
    return Math.round(vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2);
  }, [apartments]);

  const sorted = useMemo(() => {
    return [...baseList].sort((a, b) => {
      switch (sortBy) {
        case 'price_asc':
          return a.price - b.price;
        case 'price_desc':
          return b.price - a.price;
        case 'ppm_asc':
          return pricePerMeterOf(a) - pricePerMeterOf(b);
        case 'area_asc':
          return a.area - b.area;
        case 'area_desc':
          return b.area - a.area;
        case 'newest':
          return timestampOf(b) - timestampOf(a);
        default:
          return 0;
      }
    });
  }, [baseList, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [sourceFilter, sortBy, apartments]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const marketDeltaOf = (a: Apartment): number | null => {
    if (medianPpm <= 0) return null;
    const ppm = pricePerMeterOf(a);
    if (!Number.isFinite(ppm) || ppm <= 0) return null;
    return Math.round(((ppm - medianPpm) / medianPpm) * 100);
  };

  if (isLoading) {
    return (
      <div className={viewMode === 'grid' ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'space-y-3'}>
        {[...Array(8)].map((_, i) => (
          <ApartmentSkeleton key={i} variant={viewMode === 'list' ? 'compact' : 'default'} />
        ))}
      </div>
    );
  }

  if (apartments.length === 0) {
    return (
      <EmptyState
        hasFilters={hasActiveFilters}
        onReset={onResetFilters}
        filters={filters}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Trust note: закрывает главные жалобы из отзывов (спам-звонки, слив данных, дубли) */}
      <div className="flex items-start gap-2 rounded-xl border border-emerald-200/60 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 px-3 py-2 text-xs sm:text-sm text-muted-foreground">
        <ShieldCheck className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
        <span>
          <span className="font-medium text-foreground">Без звонков и спама.</span>{' '}
          Мы не просим телефон, не звоним и не передаём данные — контакты только на сайте источника. Дубли объявлений склеены.
        </span>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 p-3 bg-muted/30 rounded-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-sm text-muted-foreground">
              Найдено <span className="font-semibold text-foreground">{baseList.length}</span> {pluralVariants(baseList.length)}
            </span>
            {medianPpm > 0 && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="Медианная цена за м² по текущей выдаче">
                <TrendingDown className="h-3.5 w-3.5" />
                Медиана: {formatPrice(medianPpm)}/м²
              </span>
            )}
            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={onResetFilters} className="gap-1">
                <X className="h-3.5 w-3.5" />
                Сбросить фильтры
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {sourceList.length > 1 && (
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="h-9 px-3 py-1.5 text-sm rounded-lg border border-input bg-background focus-visible:ring-2 focus-visible:ring-primary"
                aria-label="Источник"
              >
                <option value="all">Все источники</option>
                {sourceList.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            )}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="h-9 px-3 py-1.5 text-sm rounded-lg border border-input bg-background focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Сортировка"
            >
              <option value="relevance">По релевантности</option>
              <option value="price_asc">Цена ↑</option>
              <option value="price_desc">Цена ↓</option>
              <option value="ppm_asc">Цена за м² ↑</option>
              <option value="area_asc">Площадь ↑</option>
              <option value="area_desc">Площадь ↓</option>
              <option value="newest">Сначала свежие</option>
            </select>

            <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
              <Button
                variant={viewMode === 'grid' ? 'default' : 'ghost'}
                size="icon"
                onClick={() => onViewModeChange('grid')}
                aria-label="Сетка"
              >
                <Grid className="h-4 w-4" />
              </Button>
              <Button
                variant={viewMode === 'list' ? 'default' : 'ghost'}
                size="icon"
                onClick={() => onViewModeChange('list')}
                aria-label="Список"
              >
                <List className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Results */}
      <AnimatePresence mode="popLayout">
        {viewMode === 'grid' ? (
          <motion.div
            key="grid"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          >
            {pageItems.map((apartment, index) => (
              <ApartmentCard
                key={(apartment.id || apartment.url) + index}
                apartment={apartment}
                index={index}
                isFavorite={isFavorite(apartment.url)}
                onToggleFavorite={onToggleFavorite}
                onOpen={onOpenModal}
                variant="default"
                marketDelta={marketDeltaOf(apartment)}
              />
            ))}
          </motion.div>
        ) : (
          <motion.div
            key="list"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="space-y-3"
          >
            {pageItems.map((apartment, index) => (
              <ApartmentCard
                key={(apartment.id || apartment.url) + index}
                apartment={apartment}
                index={index}
                isFavorite={isFavorite(apartment.url)}
                onToggleFavorite={onToggleFavorite}
                onOpen={onOpenModal}
                variant="compact"
                marketDelta={marketDeltaOf(apartment)}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Рабочая пагинация */}
      {totalPages > 1 && (
        <div className="flex flex-col items-center gap-2 pt-2">
          <div className="flex items-center justify-center gap-1 flex-wrap">
            <Button variant="outline" size="sm" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
              Назад
            </Button>
            {pageNumbers(safePage, totalPages).map((p, i) =>
              p === '…' ? (
                <span key={`e${i}`} className="px-1 text-muted-foreground">…</span>
              ) : (
                <Button
                  key={p}
                  variant={p === safePage ? 'default' : 'outline'}
                  size="icon"
                  className={cn('h-9 w-9')}
                  onClick={() => setPage(p)}
                  aria-label={`Страница ${p}`}
                  aria-current={p === safePage ? 'page' : undefined}
                >
                  {p}
                </Button>
              )
            )}
            <Button variant="outline" size="sm" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>
              Вперёд
            </Button>
          </div>
          <span className="text-xs text-muted-foreground">
            Показано {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, sorted.length)} из {sorted.length}
          </span>
        </div>
      )}
    </div>
  );
}

function EmptyState({ hasFilters, onReset, filters }: { hasFilters: boolean; onReset: () => void; filters: SearchFilters }) {
  const suggestions = [
    'Попробуй увеличить бюджет',
    'Убери фильтр по районам',
    'Расширь диапазон площадей',
    'Выбери "Любое" кол-во комнат',
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center py-16 px-4 text-center"
    >
      <div className="mb-6 p-4 rounded-full bg-muted">
        <svg className="h-12 w-12 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>
      <h3 className="text-xl font-semibold mb-2">Ничего не найдено</h3>
      <p className="text-muted-foreground mb-6 max-w-sm">
        {hasFilters
          ? 'Попробуй изменить параметры поиска:'
          : 'К сожалению, по твоему запросу нет объявлений прямо сейчас.'
        }
      </p>

      {hasFilters && (
        <div className="flex flex-wrap justify-center gap-2 mb-4">
          {suggestions.map((s, i) => (
            <Button key={i} variant="outline" size="sm" onClick={onReset}>
              {s}
            </Button>
          ))}
        </div>
      )}

      <Button onClick={onReset} className="w-full sm:w-auto">
        <X className="h-4 w-4 mr-2" />
        {hasFilters ? 'Сбросить все фильтры' : 'Попробовать другой запрос'}
      </Button>
    </motion.div>
  );
}
