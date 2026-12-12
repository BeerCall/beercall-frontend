import {memo, useEffect, useMemo, useRef, useState} from 'react';
import type {KeyboardEvent, ReactNode} from 'react';
import {AlertCircle, RefreshCw, RotateCcw, Search, SlidersHorizontal, Trophy, X} from 'lucide-react';
import type {
    BardexCardOut,
    BardexCityProgress,
    BardexCollectionOut,
    BarRarity,
} from '../../types/bardex';
import BardexCard from '../Bardex/BardexCard';
import {normalizeSearch} from '../../lib/bardex';

type StatusFilter = 'all' | 'captured' | 'locked';

interface BardexFilters {
    query: string;
    district: string;
    type: string;
    rarity: BarRarity | 'all';
    status: StatusFilter;
}

interface BardexPanelProps {
    collection: BardexCollectionOut | undefined;
    isLoading: boolean;
    isError: boolean;
    isFetching: boolean;
    onRetry: () => void;
    isOwnProfile: boolean;
    selectedId: string | null;
    onSelectCard: (card: BardexCardOut) => void;
    highlightId: string | null;
    /** Remonte les ids de la liste filtrée pour la navigation Préc./Suiv. */
    onFilteredIdsChange: (ids: string[]) => void;
}

const RARITY_ORDER: BarRarity[] = ['common', 'rare', 'epic', 'legendary'];

const RARITY_LABEL: Record<BarRarity, string> = {
    common: 'Commun',
    rare: 'Rare',
    epic: 'Épique',
    legendary: 'Légendaire',
};

const RARITY_CHIP_ACTIVE: Record<BarRarity, string> = {
    common: 'bg-slate-700 text-white shadow-sm',
    rare: 'bg-sky-600 text-white shadow-sm',
    epic: 'bg-violet-600 text-white shadow-sm',
    legendary: 'bg-amber-500 text-amber-950 shadow-sm',
};

const percentOf = (captured: number, total: number) =>
    total > 0 ? Math.min(100, Math.round((captured / total) * 100)) : 0;

function matchesFilters(card: BardexCardOut, filters: BardexFilters): boolean {
    if (filters.status === 'captured' && !card.captured) return false;
    if (filters.status === 'locked' && card.captured) return false;
    if (filters.district !== 'all' && (card.district ?? '').trim() !== filters.district.trim()) return false;
    if (filters.type !== 'all' && card.type !== filters.type) return false;
    if (filters.rarity !== 'all' && card.rarity !== filters.rarity) return false;
    const query = normalizeSearch(filters.query.trim());
    if (!query) return true;
    const haystack = normalizeSearch(
        [card.name, card.district ?? '', card.address ?? '', card.city, card.type, card.dex_num].join(' '),
    );
    return haystack.includes(query);
}

/**
 * Onglet Bardex du profil : progression, filtres de la grille (recherche,
 * quartier, type, rareté, statut) et collection complète. La sélection d'une
 * carte remonte à `BardexTab`, qui l'affiche dans l'inspecteur 3D (R1/R2).
 */
export default function BardexPanel({
    collection,
    isLoading,
    isError,
    isFetching,
    onRetry,
    isOwnProfile,
    selectedId,
    onSelectCard,
    highlightId,
    onFilteredIdsChange,
}: BardexPanelProps) {
    const [selectedCity, setSelectedCity] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [district, setDistrict] = useState('all');
    const [type, setType] = useState('all');
    const [rarity, setRarity] = useState<BarRarity | 'all'>('all');
    const [status, setStatus] = useState<StatusFilter>('all');
    // Les filtres avancés restent repliés : seule une bande compacte (titre,
    // progression, recherche) est collante au-dessus de la grille (M1).
    const [filtersOpen, setFiltersOpen] = useState(false);
    const filtersRef = useRef<HTMLDivElement>(null);
    const [isWide, setIsWide] = useState(
        () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches,
    );

    useEffect(() => {
        const media = window.matchMedia('(min-width: 1024px)');
        const update = () => setIsWide(media.matches);
        media.addEventListener('change', update);
        return () => media.removeEventListener('change', update);
    }, []);

    const cities = useMemo<BardexCityProgress[]>(() => collection?.cities ?? [], [collection]);

    const allCards = useMemo<BardexCardOut[]>(() => {
        const cards = collection?.cards ?? [];
        return [...cards].sort(
            (a, b) =>
                a.city.localeCompare(b.city, 'fr') ||
                a.dex_num.localeCompare(b.dex_num, 'fr', {numeric: true}),
        );
    }, [collection]);

    const baseCards = useMemo<BardexCardOut[]>(() => {
        if (!selectedCity) return allCards;
        return allCards.filter((card) => card.city === selectedCity);
    }, [allCards, selectedCity]);

    const filters = useMemo<BardexFilters>(
        () => ({query, district, type, rarity, status}),
        [query, district, type, rarity, status],
    );

    const filteredCards = useMemo(
        () => baseCards.filter((card) => matchesFilters(card, filters)),
        [baseCards, filters],
    );

    const districtOptions = useMemo(() => {
        const values = new Set<string>();
        for (const card of baseCards) {
            const value = card.district?.trim();
            if (value) values.add(value);
        }
        return [...values].sort((a, b) => a.localeCompare(b, 'fr'));
    }, [baseCards]);

    const typeOptions = useMemo(() => {
        const values = new Set<string>();
        for (const card of baseCards) values.add(card.type);
        return [...values].sort((a, b) => a.localeCompare(b, 'fr'));
    }, [baseCards]);

    const districtCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const card of baseCards) {
            const value = card.district?.trim();
            if (!value) continue;
            if (!matchesFilters(card, {...filters, district: 'all'})) continue;
            counts.set(value, (counts.get(value) ?? 0) + 1);
        }
        return counts;
    }, [baseCards, filters]);

    const typeCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const card of baseCards) {
            if (!matchesFilters(card, {...filters, type: 'all'})) continue;
            counts.set(card.type, (counts.get(card.type) ?? 0) + 1);
        }
        return counts;
    }, [baseCards, filters]);

    const rarityCounts = useMemo(() => {
        const counts = new Map<BarRarity, number>();
        for (const card of baseCards) {
            if (!matchesFilters(card, {...filters, rarity: 'all'})) continue;
            counts.set(card.rarity, (counts.get(card.rarity) ?? 0) + 1);
        }
        return counts;
    }, [baseCards, filters]);

    const rarityAllCount = useMemo(
        () => baseCards.filter((card) => matchesFilters(card, {...filters, rarity: 'all'})).length,
        [baseCards, filters],
    );

    const statusCounts = useMemo(() => {
        let captured = 0;
        let locked = 0;
        for (const card of baseCards) {
            if (!matchesFilters(card, {...filters, status: 'all'})) continue;
            if (card.captured) captured += 1;
            else locked += 1;
        }
        return {captured, locked};
    }, [baseCards, filters]);

    const districtAllCount = useMemo(
        () => baseCards.filter((card) => matchesFilters(card, {...filters, district: 'all'})).length,
        [baseCards, filters],
    );

    const typeAllCount = useMemo(
        () => baseCards.filter((card) => matchesFilters(card, {...filters, type: 'all'})).length,
        [baseCards, filters],
    );

    const filteredIds = useMemo(() => filteredCards.map((card) => card.id), [filteredCards]);

    // Navigation Préc./Suiv. de l'inspecteur : la liste filtrée fait foi.
    useEffect(() => {
        onFilteredIdsChange(filteredIds);
    }, [filteredIds, onFilteredIdsChange]);

    // Ouverture des filtres depuis une grille déjà défilée : amener le panneau
    // sous la bande collante (`scroll-padding-top` évite qu'elle le masque).
    useEffect(() => {
        if (!filtersOpen) return;
        filtersRef.current?.scrollIntoView({block: 'nearest'});
    }, [filtersOpen]);

    const resetFilters = () => {
        setQuery('');
        setDistrict('all');
        setType('all');
        setRarity('all');
        setStatus('all');
        setSelectedCity(null);
    };

    // Changer de ville invalide les options quartier/type de la ville précédente.
    const handleCityChange = (city: string | null) => {
        setSelectedCity(city);
        setDistrict('all');
        setType('all');
    };

    const hasActiveFilters =
        query.trim().length > 0 ||
        district !== 'all' ||
        type !== 'all' ||
        rarity !== 'all' ||
        status !== 'all' ||
        selectedCity !== null;

    // Badge du bouton « Filtres » : la recherche reste visible dans la bande,
    // seuls les filtres repliés sont comptés.
    const activeFilterCount = [
        district !== 'all',
        type !== 'all',
        rarity !== 'all',
        status !== 'all',
        selectedCity !== null,
    ].filter(Boolean).length;

    if (isLoading) {
        return (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
                <div className="h-10 w-10 animate-spin rounded-full border-4 border-beer border-t-transparent"/>
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                    Chargement du Bardex…
                </p>
            </div>
        );
    }

    if (isError || !collection) {
        return (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
                <AlertCircle size={36} className="text-gray-300"/>
                <div>
                    <p className="text-sm font-black uppercase italic tracking-tight text-gray-700">
                        Bardex indisponible
                    </p>
                    <p className="mt-1 text-[11px] font-bold text-gray-400">
                        Impossible de charger la collection pour le moment.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onRetry}
                    disabled={isFetching}
                    className="inline-flex items-center gap-2 rounded-full bg-beer px-5 py-2.5 text-[10px] font-black uppercase tracking-widest text-white shadow-sm transition-transform active:scale-95 disabled:opacity-60"
                >
                    <RefreshCw size={14} className={isFetching ? 'animate-spin' : undefined}/>
                    Réessayer
                </button>
            </div>
        );
    }

    const globalPercent = percentOf(collection.captured, collection.total);
    const showCityProgress = cities.length > 0;
    const resultCount = filteredCards.length;
    const resultLabel = `${resultCount} carte${resultCount > 1 ? 's' : ''}`;

    return (
        <div className="flex h-full min-h-0 flex-col">
            {/* `scroll-padding-top` compense la bande collante pour le
                `scrollIntoView` de la vignette mise en avant (M1). */}
            <div className="min-h-0 flex-1 overflow-y-auto hide-scrollbar [scroll-padding-top:5.5rem]">
                <div className="sticky top-0 z-20 bg-white px-5 pt-3 pb-2.5 shadow-[0_10px_18px_-16px_rgba(15,23,42,0.55)] sm:px-7">
                    <div className="flex items-center justify-between gap-3">
                        <h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-gray-400">
                            <Trophy size={14}/>
                            {isOwnProfile ? 'Mon Bardex' : 'Son Bardex'}
                        </h3>
                        <span className="text-sm font-black text-gray-900 tabular-nums">
                            {collection.captured} / {collection.total}
                        </span>
                    </div>

                    <div
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={collection.total}
                        aria-valuenow={collection.captured}
                        aria-label={`Cartes capturées : ${collection.captured} sur ${collection.total}`}
                        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-100"
                    >
                        <div
                            className="h-full rounded-full bg-beer transition-[width] duration-500"
                            style={{width: `${globalPercent}%`}}
                        />
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Search
                                size={14}
                                aria-hidden="true"
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                            />
                            <input
                                type="search"
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder="Rechercher un bar, un quartier…"
                                aria-label="Rechercher une carte"
                                className="w-full rounded-xl border border-gray-200 bg-gray-50 py-1.5 pl-9 pr-9 text-xs max-lg:text-base font-bold text-gray-800 placeholder:text-gray-400 focus:border-beer focus:bg-white focus:outline-none focus:ring-1 focus:ring-beer [&::-webkit-search-cancel-button]:hidden"
                            />
                            {query.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setQuery('')}
                                    aria-label="Effacer la recherche"
                                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-gray-400 transition-colors hover:bg-gray-200 hover:text-gray-700"
                                >
                                    <X size={13}/>
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen((open) => !open)}
                            aria-expanded={filtersOpen}
                            aria-controls="bardex-filters"
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-[10px] font-black uppercase tracking-wider transition-colors ${
                                filtersOpen || activeFilterCount > 0
                                    ? 'border-amber-300 bg-amber-50 text-beer'
                                    : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                            }`}
                        >
                            <SlidersHorizontal size={13} aria-hidden="true"/>
                            Filtres
                            {activeFilterCount > 0 && (
                                <span className="rounded-full bg-beer px-1.5 py-0.5 text-[9px] leading-none text-white tabular-nums">
                                    {activeFilterCount}
                                </span>
                            )}
                        </button>
                    </div>
                </div>

                {/* Filtres avancés : repliés derrière le bouton « Filtres »,
                    ils défilent avec la grille au lieu de rester collants. */}
                {filtersOpen && (
                    <div
                        ref={filtersRef}
                        id="bardex-filters"
                        role="region"
                        aria-label="Filtres du Bardex"
                        className="border-b border-gray-100 bg-white px-5 pb-3 pt-2 sm:px-7"
                    >
                        {showCityProgress && (
                            <div className="space-y-2">
                                {cities.map((city) => (
                                    <div key={city.city} className="space-y-1">
                                        <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest">
                                            <span className="text-gray-500">{city.city}</span>
                                            <span className="text-gray-700 tabular-nums">
                                                {city.captured} / {city.total}
                                            </span>
                                        </div>
                                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                                            <div
                                                className="h-full rounded-full bg-beer/70"
                                                style={{width: `${percentOf(city.captured, city.total)}%`}}
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {cities.length > 1 && (
                            <div className="mt-3 flex gap-2 overflow-x-auto pb-1 hide-scrollbar">
                                <CityFilterButton
                                    active={selectedCity === null}
                                    onClick={() => handleCityChange(null)}
                                >
                                    Toutes
                                </CityFilterButton>
                                {cities.map((city) => (
                                    <CityFilterButton
                                        key={city.city}
                                        active={selectedCity === city.city}
                                        onClick={() => handleCityChange(city.city)}
                                    >
                                        {city.city}
                                    </CityFilterButton>
                                ))}
                            </div>
                        )}

                        <div className="mt-3 grid grid-cols-2 gap-2">
                            <label className="min-w-0">
                                <span className="sr-only">Quartier</span>
                                <select
                                    value={district}
                                    onChange={(event) => setDistrict(event.target.value)}
                                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-2.5 py-2 text-[10px] max-lg:text-base font-black uppercase tracking-normal lg:tracking-wider text-gray-700 focus:border-beer focus:bg-white focus:outline-none focus:ring-1 focus:ring-beer"
                                >
                                    <option value="all">{isWide ? 'Quartier · tous' : 'Quartier'} ({districtAllCount})</option>
                                    {districtOptions.map((value) => (
                                        <option key={value} value={value}>
                                            {value} ({districtCounts.get(value) ?? 0})
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="min-w-0">
                                <span className="sr-only">Type de bar</span>
                                <select
                                    value={type}
                                    onChange={(event) => setType(event.target.value)}
                                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-2.5 py-2 text-[10px] max-lg:text-base font-black uppercase tracking-normal lg:tracking-wider text-gray-700 focus:border-beer focus:bg-white focus:outline-none focus:ring-1 focus:ring-beer"
                                >
                                    <option value="all">{isWide ? 'Type · tous' : 'Type'} ({typeAllCount})</option>
                                    {typeOptions.map((value) => (
                                        <option key={value} value={value}>
                                            {value} ({typeCounts.get(value) ?? 0})
                                        </option>
                                    ))}
                                </select>
                            </label>
                        </div>

                        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-0.5 hide-scrollbar">
                            <RarityChip
                                active={rarity === 'all'}
                                onClick={() => setRarity('all')}
                                label="Toutes"
                                count={rarityAllCount}
                            />
                            {RARITY_ORDER.map((value) => (
                                <RarityChip
                                    key={value}
                                    active={rarity === value}
                                    onClick={() => setRarity(value)}
                                    label={RARITY_LABEL[value]}
                                    count={rarityCounts.get(value) ?? 0}
                                    activeClassName={RARITY_CHIP_ACTIVE[value]}
                                />
                            ))}
                        </div>

                        <div className="mt-3 flex items-center gap-2">
                            <div className="flex flex-1 rounded-full bg-gray-100 p-1">
                                <StatusButton
                                    active={status === 'all'}
                                    onClick={() => setStatus('all')}
                                >
                                    Toutes
                                </StatusButton>
                                <StatusButton
                                    active={status === 'captured'}
                                    onClick={() => setStatus('captured')}
                                >
                                    Capturées {statusCounts.captured}
                                </StatusButton>
                                <StatusButton
                                    active={status === 'locked'}
                                    onClick={() => setStatus('locked')}
                                >
                                    À découvrir {statusCounts.locked}
                                </StatusButton>
                            </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2">
                            <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                                {resultLabel}
                            </span>
                            <button
                                type="button"
                                onClick={resetFilters}
                                disabled={!hasActiveFilters}
                                className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[9px] font-black uppercase tracking-widest text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 disabled:cursor-default disabled:opacity-40"
                            >
                                <RotateCcw size={11}/>
                                Réinitialiser
                            </button>
                        </div>
                    </div>
                )}

                <div className="px-5 pb-10 pt-4 sm:px-7">
                    {filteredCards.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
                            <span aria-hidden="true" className="text-4xl">🍺</span>
                            <p className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                                Aucune carte
                            </p>
                            {hasActiveFilters ? (
                                <button
                                    type="button"
                                    onClick={resetFilters}
                                    className="rounded-full bg-gray-100 px-4 py-2 text-[9px] font-black uppercase tracking-widest text-gray-600 transition-colors hover:bg-gray-200"
                                >
                                    Réinitialiser les filtres
                                </button>
                            ) : isOwnProfile ? (
                                <p className="max-w-xs text-[11px] font-bold text-gray-400">
                                    Lance ou rejoins un apéro dans un bar pour capturer une première carte.
                                </p>
                            ) : null}
                        </div>
                    ) : (
                        <div className="grid grid-cols-3 gap-2">
                            {filteredCards.map((card) => (
                                <BardexGridItem
                                    key={card.id}
                                    card={card}
                                    selected={card.id === selectedId}
                                    highlighted={card.id === highlightId}
                                    onSelect={onSelectCard}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

interface BardexGridItemProps {
    card: BardexCardOut;
    selected: boolean;
    highlighted: boolean;
    onSelect: (card: BardexCardOut) => void;
}

const BardexGridItem = memo(function BardexGridItem({
    card,
    selected,
    highlighted,
    onSelect,
}: BardexGridItemProps) {
    const itemRef = useRef<HTMLDivElement>(null);

    // Carte d'arrivée (`?card=`) ou atterrissage du vol : la rendre visible
    // sans la laisser sous l'en-tête collant ni faire défiler le profil.
    useEffect(() => {
        if (!highlighted) return;
        itemRef.current?.scrollIntoView({block: 'center'});
    }, [highlighted]);

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect(card);
        }
    };

    return (
        <div
            ref={itemRef}
            role="button"
            tabIndex={0}
            aria-label={card.captured
                ? `Voir la carte ${card.name}`
                : `Sélectionner la carte non capturée numéro ${card.dex_num}`}
            aria-pressed={selected}
            onClick={() => onSelect(card)}
            onKeyDown={handleKeyDown}
            className={`relative cursor-pointer rounded-[14px] text-left transition-transform active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-beer focus-visible:ring-offset-2 ${
                selected ? 'ring-2 ring-amber-500 ring-offset-1 shadow-md' : ''
            } ${highlighted ? 'shadow-[0_0_0_4px_rgba(251,191,36,0.85)]' : ''}`}
        >
            <BardexCard bar={card} captured={card.captured} size="thumb"/>
            {!card.active && card.captured && (
                <span className="pointer-events-none absolute bottom-8 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-white">
                    Inactif
                </span>
            )}
        </div>
    );
});

interface CityFilterButtonProps {
    active: boolean;
    onClick: () => void;
    children: string;
}

function CityFilterButton({active, onClick, children}: CityFilterButtonProps) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-black uppercase tracking-widest transition-colors ${
                active
                    ? 'bg-beer text-white shadow-sm'
                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}
        >
            {children}
        </button>
    );
}

interface RarityChipProps {
    active: boolean;
    onClick: () => void;
    label: string;
    count: number;
    activeClassName?: string;
}

function RarityChip({active, onClick, label, count, activeClassName}: RarityChipProps) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={`shrink-0 rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-wider transition-colors ${
                active
                    ? activeClassName ?? 'bg-beer text-white shadow-sm'
                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}
        >
            {label} {count}
        </button>
    );
}

interface StatusButtonProps {
    active: boolean;
    onClick: () => void;
    children: ReactNode;
}

function StatusButton({active, onClick, children}: StatusButtonProps) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={`flex-1 rounded-full px-2 py-1.5 text-[9px] font-black uppercase tracking-wider transition-colors ${
                active ? 'bg-white text-beer shadow-sm' : 'text-gray-500 hover:text-gray-800'
            }`}
        >
            {children}
        </button>
    );
}
