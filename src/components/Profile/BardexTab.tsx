import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {useSearchParams} from 'react-router-dom';
import {useBardexCollection} from '../../hooks/useBardex';
import type {BardexCardOut} from '../../types/bardex';
import BardexInspector from './BardexInspector';
import BardexPanel from './BardexPanel';

interface BardexTabProps {
    userRef: string;
    isOwnProfile: boolean;
    /** Sélecteur segmenté du profil, rendu au-dessus de l'inspecteur. */
    tabsSelector: ReactNode;
}

/** Dernière capture (captured_at le plus récent), sinon première carte. */
function pickSelectedCard(cards: BardexCardOut[], cardParam: string | null): BardexCardOut | null {
    if (cards.length === 0) return null;
    if (cardParam) {
        const direct = cards.find((card) => card.id === cardParam);
        if (direct) return direct;
    }
    const captured = cards.filter((card) => card.captured);
    if (captured.length > 0) {
        let latest = captured[0];
        let latestTime = latest.captured_at ? Date.parse(latest.captured_at) : Number.NEGATIVE_INFINITY;
        for (const card of captured.slice(1)) {
            const time = card.captured_at ? Date.parse(card.captured_at) : Number.NEGATIVE_INFINITY;
            if (time > latestTime) {
                latest = card;
                latestTime = time;
            }
        }
        return latest;
    }
    return cards[0];
}

/**
 * Onglet Bardex complet : inspecteur 3D en haut (à la place de l'avatar),
 * panneau/filtres/grille en dessous. La carte sélectionnée est portée par
 * `?card=<bar_id>` (replace), défaut = dernière capture puis première carte (R1).
 */
export default function BardexTab({userRef, isOwnProfile, tabsSelector}: BardexTabProps) {
    const {data, isLoading, isError, isFetching, refetch} = useBardexCollection(userRef);
    const [searchParams, setSearchParams] = useSearchParams();
    const scrollRef = useRef<HTMLDivElement>(null);

    const cardParam = searchParams.get('card');
    const [initialCardParam] = useState(() => searchParams.get('card'));
    const [showArrivalGlow, setShowArrivalGlow] = useState(() => Boolean(initialCardParam));

    const cards = useMemo(() => data?.cards ?? [], [data]);
    const selected = useMemo(() => pickSelectedCard(cards, cardParam), [cards, cardParam]);
    const selectedId = selected?.id ?? null;
    const highlightId = showArrivalGlow && selectedId === initialCardParam ? selectedId : null;

    // Synchronise la sélection dans l'URL (replace, jamais d'entrée d'historique).
    useEffect(() => {
        if (!selected || cardParam === selected.id) return;
        const next = new URLSearchParams(searchParams);
        next.set('card', selected.id);
        setSearchParams(next, {replace: true});
    }, [selected, cardParam, searchParams, setSearchParams]);

    // Arrivée avec `?card=` (transition depuis l'animation) : mise en évidence
    // temporaire de la vignette dans la grille, une fois la carte résolue.
    useEffect(() => {
        if (!showArrivalGlow || !selectedId || selectedId !== initialCardParam) return;
        const timer = window.setTimeout(() => setShowArrivalGlow(false), 2800);
        return () => window.clearTimeout(timer);
    }, [showArrivalGlow, selectedId, initialCardParam]);

    const handleSelectCard = useCallback(
        (card: BardexCardOut) => {
            const next = new URLSearchParams(searchParams);
            next.set('card', card.id);
            setSearchParams(next, {replace: true});
            setShowArrivalGlow(false);
            scrollRef.current?.scrollTo({top: 0, behavior: 'smooth'});
        },
        [searchParams, setSearchParams],
    );

    return (
        <div className="flex h-full flex-1 flex-col overflow-hidden">
            <div className="h-[50vh] w-full pt-[calc(112px+env(safe-area-inset-top))] pb-14 relative shrink-0">
                {tabsSelector}
                <BardexInspector
                    card={selected}
                    isLoading={isLoading}
                    isError={isError}
                    isOwnProfile={isOwnProfile}
                />
            </div>

            <div className="flex-1 min-h-0 bg-white rounded-t-[3rem] shadow-[0_-20px_50px_rgba(0,0,0,0.1)] flex flex-col overflow-hidden z-20 relative">
                <BardexPanel
                    collection={data}
                    isLoading={isLoading}
                    isError={isError}
                    isFetching={isFetching}
                    onRetry={() => void refetch()}
                    isOwnProfile={isOwnProfile}
                    selectedId={selectedId}
                    onSelectCard={handleSelectCard}
                    highlightId={highlightId}
                    scrollRef={scrollRef}
                />
            </div>
        </div>
    );
}
