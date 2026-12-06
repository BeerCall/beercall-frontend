import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {useSearchParams} from 'react-router-dom';
import {useBardexCollection} from '../../hooks/useBardex';
import {useBardexTransitionStore} from '../../store/useBardexTransitionStore';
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
 *
 * `card=` est suivi à chaque navigation (pas seulement au montage) : la carte
 * visée est mise en évidence et amenée dans la grille. Les flèches clavier
 * parcourent la liste filtrée remontée par le panneau.
 */
export default function BardexTab({userRef, isOwnProfile, tabsSelector}: BardexTabProps) {
    const {data, isLoading, isError, isFetching, refetch} = useBardexCollection(userRef);
    const [searchParams, setSearchParams] = useSearchParams();

    const cardParam = searchParams.get('card');
    const [arrivalCardId, setArrivalCardId] = useState<string | null>(() => cardParam);
    const [filteredIds, setFilteredIds] = useState<string[]>([]);
    const previousCardParam = useRef<string | null>(cardParam);
    // Sélection interne : ne doit pas déclencher la mise en évidence d'arrivée.
    const internalSelection = useRef<string | null>(null);

    const cards = useMemo(() => data?.cards ?? [], [data]);
    const selected = useMemo(() => pickSelectedCard(cards, cardParam), [cards, cardParam]);
    const selectedId = selected?.id ?? null;
    // Halo de la vignette : arrivée `?card=` ou atterrissage du vol de la carte.
    const landedBarId = useBardexTransitionStore((state) => state.landedBarId);
    const highlightId =
        arrivalCardId && selectedId === arrivalCardId
            ? selectedId
            : landedBarId && selectedId === landedBarId
                ? landedBarId
                : null;

    // Handler stable : `setSearchParams` fonctionnel évite de dépendre de l'objet
    // de recherche, donc le memo des 254 vignettes reste effectif.
    const setCardParam = useCallback(
        (cardId: string) => {
            setSearchParams((previous) => {
                const next = new URLSearchParams(previous);
                next.set('card', cardId);
                return next;
            }, {replace: true});
        },
        [setSearchParams],
    );

    // URL → sélection : suit `card=` à chaque navigation externe (lien, retour).
    // La mise à jour d'état est différée (microtâche) pour ne pas déclencher de
    // rendu en cascade depuis le corps de l'effet.
    useEffect(() => {
        if (cardParam === previousCardParam.current) return;
        previousCardParam.current = cardParam;
        if (!cardParam) {
            queueMicrotask(() => setArrivalCardId(null));
            return;
        }
        if (internalSelection.current === cardParam) {
            internalSelection.current = null;
            return;
        }
        queueMicrotask(() => setArrivalCardId(cardParam));
    }, [cardParam]);

    // Sélection par défaut (dernière capture) → URL, sans entrée d'historique.
    useEffect(() => {
        if (!selected || cardParam === selected.id) return;
        internalSelection.current = selected.id;
        setCardParam(selected.id);
    }, [selected, cardParam, setCardParam]);

    // Mise en évidence temporaire de la carte d'arrivée, une fois résolue.
    useEffect(() => {
        if (!arrivalCardId || !selectedId || selectedId !== arrivalCardId) return;
        const timer = window.setTimeout(() => setArrivalCardId(null), 2800);
        return () => window.clearTimeout(timer);
    }, [arrivalCardId, selectedId]);

    const handleSelectCard = useCallback(
        (card: BardexCardOut) => {
            internalSelection.current = card.id;
            setCardParam(card.id);
            setArrivalCardId(null);
        },
        [setCardParam],
    );

    const cardById = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
    const selectedIndex = selectedId ? filteredIds.indexOf(selectedId) : -1;
    const previousCard = selectedIndex > 0 ? cardById.get(filteredIds[selectedIndex - 1]) ?? null : null;
    const nextCard =
        selectedIndex >= 0 && selectedIndex < filteredIds.length - 1
            ? cardById.get(filteredIds[selectedIndex + 1]) ?? null
            : null;

    const goToPrevious = useCallback(() => {
        if (previousCard) handleSelectCard(previousCard);
    }, [previousCard, handleSelectCard]);

    const goToNext = useCallback(() => {
        if (nextCard) handleSelectCard(nextCard);
    }, [nextCard, handleSelectCard]);

    // Flèches clavier dans la liste filtrée, hors champs de saisie et dialogues.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented) return;
            const target = event.target as HTMLElement | null;
            if (
                target &&
                (target.tagName === 'INPUT' ||
                    target.tagName === 'SELECT' ||
                    target.tagName === 'TEXTAREA' ||
                    target.isContentEditable)
            ) {
                return;
            }
            if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
            if (event.key === 'ArrowLeft' && previousCard) {
                event.preventDefault();
                goToPrevious();
            } else if (event.key === 'ArrowRight' && nextCard) {
                event.preventDefault();
                goToNext();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [goToPrevious, goToNext, previousCard, nextCard]);

    return (
        <div
            role="region"
            aria-label={isOwnProfile ? 'Mon Bardex' : 'Son Bardex'}
            className="flex h-full flex-1 flex-col overflow-hidden"
        >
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
                    onFilteredIdsChange={setFilteredIds}
                />
            </div>
        </div>
    );
}
