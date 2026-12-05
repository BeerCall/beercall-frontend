import {memo, useCallback, useMemo, useState} from 'react';
import type {KeyboardEvent} from 'react';
import {AlertCircle, RefreshCw, Trophy} from 'lucide-react';
import {useBardexCollection} from '../../hooks/useBardex';
import type {BardexCardOut, BardexCityProgress} from '../../types/bardex';
import BardexCard from '../Bardex/BardexCard';
import BardexCardDetail from './BardexCardDetail';

interface BardexPanelProps {
    /** `'me'` pour son propre profil, sinon l'identifiant public du profil consulté. */
    userRef: string;
    isOwnProfile: boolean;
}

const percentOf = (captured: number, total: number) =>
    total > 0 ? Math.min(100, Math.round((captured / total) * 100)) : 0;

/**
 * Onglet Bardex du profil : progression globale et par ville, filtre de ville,
 * grille complète de cartes (silhouettes masquées par l'API pour les non capturées)
 * et détail au clic sur une carte capturée (plan-bardex §5 F4).
 */
export default function BardexPanel({userRef, isOwnProfile}: BardexPanelProps) {
    const {data, isLoading, isError, isFetching, refetch} = useBardexCollection(userRef);
    const [selectedCity, setSelectedCity] = useState<string | null>(null);
    const [selectedCard, setSelectedCard] = useState<BardexCardOut | null>(null);
    const openCard = useCallback((card: BardexCardOut) => setSelectedCard(card), []);

    const cities = useMemo<BardexCityProgress[]>(() => data?.cities ?? [], [data]);

    const cards = useMemo<BardexCardOut[]>(() => {
        const all = data?.cards ?? [];
        const filtered = selectedCity ? all.filter((card) => card.city === selectedCity) : all;
        return [...filtered].sort(
            (a, b) =>
                a.city.localeCompare(b.city, 'fr') ||
                a.dex_num.localeCompare(b.dex_num, 'fr', {numeric: true}),
        );
    }, [data, selectedCity]);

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

    if (isError || !data) {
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
                    onClick={() => void refetch()}
                    disabled={isFetching}
                    className="inline-flex items-center gap-2 rounded-full bg-beer px-5 py-2.5 text-[10px] font-black uppercase tracking-widest text-white shadow-sm transition-transform active:scale-95 disabled:opacity-60"
                >
                    <RefreshCw size={14} className={isFetching ? 'animate-spin' : undefined}/>
                    Réessayer
                </button>
            </div>
        );
    }

    const globalPercent = percentOf(data.captured, data.total);
    const showCityProgress = cities.length > 0;

    return (
        <div className="flex h-full min-h-0 flex-col">
            <div className="shrink-0 px-5 pt-5 sm:px-7 sm:pt-6">
                <div className="flex items-end justify-between gap-3">
                    <h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-gray-400">
                        <Trophy size={14}/>
                        {isOwnProfile ? 'Mon Bardex' : 'Son Bardex'}
                    </h3>
                    <span className="text-sm font-black text-gray-900 tabular-nums">
                        {data.captured} / {data.total}
                    </span>
                </div>

                <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={data.total}
                    aria-valuenow={data.captured}
                    aria-label={`Cartes capturées : ${data.captured} sur ${data.total}`}
                    className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-100"
                >
                    <div
                        className="h-full rounded-full bg-beer transition-[width] duration-500"
                        style={{width: `${globalPercent}%`}}
                    />
                </div>

                {showCityProgress && (
                    <div className="mt-4 space-y-2.5">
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
                    <div className="mt-4 flex gap-2 overflow-x-auto pb-1 hide-scrollbar">
                        <CityFilterButton
                            active={selectedCity === null}
                            onClick={() => setSelectedCity(null)}
                        >
                            Toutes
                        </CityFilterButton>
                        {cities.map((city) => (
                            <CityFilterButton
                                key={city.city}
                                active={selectedCity === city.city}
                                onClick={() => setSelectedCity(city.city)}
                            >
                                {city.city}
                            </CityFilterButton>
                        ))}
                    </div>
                )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10 pt-4 hide-scrollbar sm:px-7">
                {cards.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
                        <span aria-hidden="true" className="text-4xl">🍺</span>
                        <p className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                            {selectedCity ? `Aucune carte à ${selectedCity}` : 'Aucune carte pour le moment'}
                        </p>
                        {isOwnProfile && (
                            <p className="max-w-xs text-[11px] font-bold text-gray-400">
                                Lance ou rejoins un apéro dans un bar pour capturer une première carte.
                            </p>
                        )}
                    </div>
                ) : (
                    <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3">
                        {cards.map((card) => (
                            <BardexGridItem
                                key={card.id}
                                card={card}
                                onOpen={openCard}
                            />
                        ))}
                    </div>
                )}
            </div>

            {selectedCard && (
                <BardexCardDetail card={selectedCard} onClose={() => setSelectedCard(null)}/>
            )}
        </div>
    );
}

interface BardexGridItemProps {
    card: BardexCardOut;
    onOpen: (card: BardexCardOut) => void;
}

const BardexGridItem = memo(function BardexGridItem({card, onOpen}: BardexGridItemProps) {
    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onOpen(card);
        }
    };

    return (
        <div
            role={card.captured ? 'button' : 'img'}
            tabIndex={card.captured ? 0 : undefined}
            aria-label={card.captured
                ? `Voir la carte ${card.name}`
                : `Carte non capturée numéro ${card.dex_num}`}
            onClick={card.captured ? () => onOpen(card) : undefined}
            onKeyDown={card.captured ? handleKeyDown : undefined}
            className={`relative rounded-xl text-left focus:outline-none ${
                card.captured
                    ? 'cursor-pointer transition-transform active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-beer focus-visible:ring-offset-2'
                    : 'cursor-default'
            }`}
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

