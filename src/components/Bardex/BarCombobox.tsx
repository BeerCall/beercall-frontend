import {useEffect, useId, useMemo, useRef, useState, type KeyboardEvent} from 'react';
import {AlertTriangle, Check, MapPin, Search, X} from 'lucide-react';
import {useBars} from '../../hooks/useBardex';
import {BARDEX_CAPTURE_RADIUS_METERS, distanceMeters, normalizeSearch} from '../../lib/bardex';
import type {BarOut, BarRarity} from '../../types/bardex';

/** Maximum d'options de bar affichées (T10). */
const MAX_OPTIONS = 50;

const RARITY_BADGE: Record<BarRarity, string> = {
    common: 'bg-slate-100 text-slate-700',
    rare: 'bg-sky-100 text-sky-800',
    epic: 'bg-violet-100 text-violet-800',
    legendary: 'bg-amber-100 text-amber-900',
};

interface BarComboboxProps {
    /** Bar sélectionné, ou rien (le lieu est facultatif, R3). */
    value: BarOut | null;
    onChange: (value: BarOut | null) => void;
    /** Position de référence pour le tri et le badge « à portée » (GPS live ou point carte). */
    origin: {lat: number; lng: number} | null;
    /** Libellé du champ. */
    label?: string;
    /** Ville du catalogue ; omis pour toutes les villes. */
    city?: string;
    /** Avertit quand le bar sélectionné est hors de la zone de capture (> 500 m). */
    warnOutOfRange?: boolean;
    /**
     * Sens d'ouverture de la liste. `down` (défaut) la déploie sous le champ en
     * surcouche des champs suivants ; `up` l'ouvre au-dessus du champ, dans
     * l'espace libre (photo de la modale de création) — jamais sous le bouton.
     */
    listPlacement?: 'down' | 'up';
}

interface BarOption {
    bar: BarOut;
    distance: number | null;
}

function formatDistance(distance: number): string {
    return distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`;
}

/**
 * Combobox WAI-ARIA de bars Bardex (D1, §5 F2, R3).
 *
 * Recherche `normalizeSearch` sur le nom puis le quartier/l'adresse, tri par
 * distance depuis `origin` (alphabétique sinon), 50 options rendues maximum.
 * Le lieu est facultatif : bouton ✕ et Échap effacent la sélection.
 */
export default function BarCombobox({
    value,
    onChange,
    origin,
    label = 'Lieu (facultatif)',
    city,
    warnOutOfRange = false,
    listPlacement = 'down',
}: BarComboboxProps) {
    const baseId = useId();

    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const previousActiveIndexRef = useRef<number | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    // Hauteur maximale de la liste calculée sur l'espace réellement visible
    // (clavier compris), pour ne jamais passer sous le pied de la feuille (Mo3).
    const [listMaxHeight, setListMaxHeight] = useState<number | null>(null);

    const {data: bars = [], isLoading, isError} = useBars(city);

    const {results, visibleResults} = useMemo(() => {
        const normalizedQuery = normalizeSearch(query.trim());
        const withDistance: BarOption[] = bars.map((bar) => ({
            bar,
            distance: origin
                ? distanceMeters(origin.lat, origin.lng, bar.latitude, bar.longitude)
                : null,
        }));

        const filtered = normalizedQuery
            ? withDistance.filter(({bar}) => {
                const name = normalizeSearch(bar.name);
                const place = normalizeSearch([bar.district ?? '', bar.address ?? ''].join(' '));
                return name.includes(normalizedQuery) || place.includes(normalizedQuery);
            })
            : withDistance;

        filtered.sort((a, b) => {
            if (normalizedQuery) {
                const aName = normalizeSearch(a.bar.name).includes(normalizedQuery) ? 0 : 1;
                const bName = normalizeSearch(b.bar.name).includes(normalizedQuery) ? 0 : 1;
                if (aName !== bName) return aName - bName;
            }
            if (a.distance !== null && b.distance !== null) return a.distance - b.distance;
            return a.bar.name.localeCompare(b.bar.name, 'fr');
        });

        return {
            results: filtered,
            visibleResults: filtered.slice(0, MAX_OPTIONS),
        };
    }, [bars, origin, query]);

    const activeOptionIndex = Math.min(Math.max(activeIndex, 0), Math.max(visibleResults.length - 1, 0));

    const selectedDistance =
        value && origin
            ? distanceMeters(origin.lat, origin.lng, value.latitude, value.longitude)
            : null;

    const listboxId = `${baseId}-listbox`;
    const optionDomId = (index: number) => `${baseId}-option-${index}`;

    const openList = () => {
        setIsOpen(true);
        setQuery(value?.name ?? '');
        setActiveIndex(0);
    };

    const selectBar = (bar: BarOut) => {
        onChange(bar);
        setQuery('');
        setIsOpen(false);
    };

    const clearSelection = () => {
        onChange(null);
        setQuery('');
        setIsOpen(false);
    };

    const handleSearchChange = (text: string) => {
        setQuery(text);
        setIsOpen(true);
        setActiveIndex(0);
        // Toute saisie entame une nouvelle recherche : l'ancien bar ne doit plus être soumis.
        if (value) onChange(null);
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        switch (event.key) {
            case 'ArrowDown':
                event.preventDefault();
                if (!isOpen) {
                    openList();
                } else {
                    setActiveIndex(Math.min(activeOptionIndex + 1, visibleResults.length - 1));
                }
                break;
            case 'ArrowUp':
                event.preventDefault();
                if (!isOpen) {
                    setIsOpen(true);
                    setActiveIndex(visibleResults.length - 1);
                } else {
                    setActiveIndex(Math.max(activeOptionIndex - 1, 0));
                }
                break;
            case 'Home':
                if (!isOpen) return;
                event.preventDefault();
                setActiveIndex(0);
                break;
            case 'End':
                if (!isOpen) return;
                event.preventDefault();
                setActiveIndex(visibleResults.length - 1);
                break;
            case 'Enter':
                if (!isOpen) return;
                event.preventDefault();
                {
                    const option = visibleResults[activeOptionIndex];
                    if (option) selectBar(option.bar);
                }
                break;
            case 'Escape':
                event.preventDefault();
                // 1er Échap : ferme la liste ouverte. Sinon : efface la sélection.
                if (isOpen) {
                    setIsOpen(false);
                    setQuery('');
                    break;
                }
                if (value) {
                    onChange(null);
                    setQuery('');
                }
                break;
            default:
                break;
        }
    };

    const announcement = isLoading
        ? 'Chargement des bars…'
        : isError
            ? 'Catalogue des bars indisponible.'
            : `${results.length} bar${results.length === 1 ? '' : 's'} trouvé${results.length === 1 ? '' : 's'}`;

    const searchDisplayValue = isOpen ? query : value?.name ?? '';

    useEffect(() => {
        if (!isOpen) return;
        const measure = () => {
            const input = inputRef.current;
            if (!input) return;
            const rect = input.getBoundingClientRect();
            const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
            const available = listPlacement === 'up'
                ? rect.top - 8
                : viewportHeight - rect.bottom - 8;
            setListMaxHeight(Math.max(96, Math.min(288, Math.floor(available))));
        };
        measure();
        const viewport = window.visualViewport;
        window.addEventListener('resize', measure);
        viewport?.addEventListener('resize', measure);
        viewport?.addEventListener('scroll', measure);
        return () => {
            window.removeEventListener('resize', measure);
            viewport?.removeEventListener('resize', measure);
            viewport?.removeEventListener('scroll', measure);
        };
    }, [isOpen, listPlacement]);

    // Navigation clavier : ne défile que si l'option active change réellement.
    // À l'ouverture, c'est la modale qui amène le champ (un seul défilement,
    // pas de course input/liste, F11-2).
    useEffect(() => {
        if (!isOpen) {
            previousActiveIndexRef.current = null;
            return;
        }
        const previous = previousActiveIndexRef.current;
        previousActiveIndexRef.current = activeOptionIndex;
        if (previous === activeOptionIndex) return;
        if (previous === null && activeOptionIndex === 0) return;
        document
            .getElementById(`${baseId}-option-${activeOptionIndex}`)
            ?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    }, [isOpen, activeOptionIndex, baseId]);

    const focusSearch = (input: HTMLInputElement) => {
        openList();
        input.select();
    };

    return (
        <div className="space-y-3">
            <label
                htmlFor={`${baseId}-search`}
                className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 flex items-center gap-1"
            >
                <MapPin size={12}/> {label}
            </label>

            <div className="relative">
                <div className="relative">
                    <Search
                        aria-hidden="true"
                        size={18}
                        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                    <input
                        ref={inputRef}
                        id={`${baseId}-search`}
                        type="text"
                        role="combobox"
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? listboxId : undefined}
                        aria-autocomplete="list"
                        aria-haspopup="listbox"
                        aria-activedescendant={isOpen && visibleResults.length > 0 ? optionDomId(activeOptionIndex) : undefined}
                        placeholder="Rechercher un bar…"
                        value={searchDisplayValue}
                        onChange={(event) => handleSearchChange(event.target.value)}
                        onFocus={(event) => focusSearch(event.currentTarget)}
                        onBlur={() => {
                            setIsOpen(false);
                            setQuery('');
                        }}
                        onKeyDown={handleKeyDown}
                        className={`w-full min-h-[44px] pl-11 ${value ? 'pr-12' : 'pr-4'} py-3 rounded-2xl bg-gray-50 border-4 border-transparent focus:border-beer focus:outline-none font-bold text-base transition-all`}
                    />
                    {value && (
                        <button
                            type="button"
                            aria-label="Effacer le lieu"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={clearSelection}
                            className="absolute right-1 top-1/2 -translate-y-1/2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-gray-400 hover:bg-gray-200 hover:text-gray-600 transition-colors"
                        >
                            <X size={18} aria-hidden="true"/>
                        </button>
                    )}
                </div>

                <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                    {isOpen ? announcement : ''}
                </div>

                {isOpen && (
                    <ul
                        id={listboxId}
                        role="listbox"
                        aria-label={`Bars disponibles (${label})`}
                        onMouseDown={(event) => event.preventDefault()}
                        className={`absolute left-0 right-0 z-30 max-h-[min(18rem,34dvh)] overflow-y-auto rounded-2xl border-2 border-gray-100 bg-white shadow-xl divide-y divide-gray-50 ${
                            listPlacement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
                        }`}
                        style={listMaxHeight !== null ? {maxHeight: `${listMaxHeight}px`} : undefined}
                    >
                        {isLoading && (
                            <li role="presentation" className="px-4 py-3 text-sm text-gray-500">
                                Chargement des bars…
                            </li>
                        )}
                        {isError && (
                            <li role="presentation" className="px-4 py-3 text-sm text-red-600">
                                Impossible de charger le catalogue des bars.
                            </li>
                        )}
                        {!isLoading && !isError && visibleResults.length === 0 && (
                            <li role="presentation" className="px-4 py-3 text-sm text-gray-500">
                                Aucun bar ne correspond à « {query} ».
                            </li>
                        )}

                        {visibleResults.map(({bar, distance}, index) => {
                            const inRange = distance !== null && distance <= BARDEX_CAPTURE_RADIUS_METERS;
                            return (
                                <li
                                    key={bar.id}
                                    id={optionDomId(index)}
                                    role="option"
                                    aria-selected={activeOptionIndex === index}
                                    onMouseDown={(event) => event.preventDefault()}
                                    onClick={() => selectBar(bar)}
                                    className={`flex min-h-[44px] cursor-pointer items-center gap-3 px-3 py-2 text-left transition-colors ${activeOptionIndex === index ? 'bg-amber-50' : 'hover:bg-gray-50'}`}
                                >
                                    {bar.thumb_url ? (
                                        <img
                                            src={bar.thumb_url}
                                            alt=""
                                            width={48}
                                            height={36}
                                            loading="lazy"
                                            decoding="async"
                                            className="h-9 w-12 shrink-0 rounded object-cover"
                                        />
                                    ) : (
                                        <span aria-hidden="true" className="shrink-0 text-xl">{bar.icon}</span>
                                    )}

                                    <span className="min-w-0 flex-1">
                                        <span className="flex flex-wrap items-center gap-1.5">
                                            <span className="truncate font-black text-sm text-slate-800">{bar.name}</span>
                                            {bar.captured && (
                                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-black uppercase text-emerald-800">
                                                    <Check size={9} aria-hidden="true"/> Capturé
                                                </span>
                                            )}
                                            {inRange && (
                                                <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-black uppercase text-amber-800">
                                                    À portée
                                                </span>
                                            )}
                                        </span>
                                        <span className="mt-0.5 block truncate text-xs text-gray-500">
                                            {[bar.address, bar.district].filter(Boolean).join(' · ') || bar.city}
                                        </span>
                                        <span className="mt-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-400">
                                            <span aria-hidden="true">{bar.icon}</span>
                                            <span>{bar.type}</span>
                                            {distance !== null && <span>· {formatDistance(distance)}</span>}
                                        </span>
                                    </span>

                                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${RARITY_BADGE[bar.rarity]}`}>
                                        {bar.rarity_label}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>

            {value && (
                <div className="flex items-start gap-3 rounded-2xl bg-gray-50 p-3">
                    {value.thumb_url ? (
                        <img
                            src={value.thumb_url}
                            alt=""
                            width={48}
                            height={36}
                            loading="lazy"
                            decoding="async"
                            className="h-9 w-12 shrink-0 rounded object-cover"
                        />
                    ) : (
                        <span aria-hidden="true" className="shrink-0 text-2xl">{value.icon}</span>
                    )}
                    <div className="min-w-0 flex-1">
                        <p className="truncate font-black text-sm text-slate-800">{value.name}</p>
                        <p className="mt-0.5 truncate text-xs text-gray-500">
                            {[value.address, value.district].filter(Boolean).join(' · ') || value.city}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className={`rounded-md px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${RARITY_BADGE[value.rarity]}`}>
                                {value.rarity_label}
                            </span>
                            {value.captured && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-black uppercase text-emerald-800">
                                    <Check size={9} aria-hidden="true"/> Capturé
                                </span>
                            )}
                            {selectedDistance !== null && selectedDistance <= BARDEX_CAPTURE_RADIUS_METERS && (
                                <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-black uppercase text-amber-800">
                                    À portée
                                </span>
                            )}
                        </p>
                    </div>
                </div>
            )}

            {warnOutOfRange && value && selectedDistance !== null && selectedDistance > BARDEX_CAPTURE_RADIUS_METERS && (
                <p role="status" className="flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-xs font-bold text-amber-800">
                    <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0"/>
                    <span>
                        Ce bar est à {formatDistance(selectedDistance)}. La capture Bardex se fait à moins de{' '}
                        {BARDEX_CAPTURE_RADIUS_METERS} m.
                    </span>
                </p>
            )}
        </div>
    );
}
