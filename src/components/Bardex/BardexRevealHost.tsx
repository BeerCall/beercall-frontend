import {useCallback, useEffect, useRef, useState} from 'react';
import {useLocation, useNavigate} from 'react-router-dom';
import {useUserStore} from '../../store/useUserStore';
import {useGameUIStore} from '../../store/useGameUIStore';
import {useBardexTransitionStore, type BardexRect} from '../../store/useBardexTransitionStore';
import {useDocumentVisible} from '../../hooks/useDocumentVisible';
import {useMarkRevealed, usePendingReveals} from '../../hooks/useBardex';
import type {BardexRevealOut} from '../../types/bardex';
import BardexUnlockOverlay from './BardexUnlockOverlay';
import BardexFlightLayer from './BardexFlightLayer';

function prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Monte la cinématique d'ouverture pour chaque capture Bardex en attente.
 * Ne fait rien pour un visiteur non connecté (aucun appel API). Joue les
 * captures une par une et ne rejoue jamais celle affichée ou déjà traitée
 * pendant la session ; refait un point sur les captures au retour au premier plan.
 * La couche volante est montée ici (donc dans `Layout`) pour survivre à la
 * navigation vers le Bardex (R13).
 */
export default function BardexRevealHost() {
    const isAuthenticated = useUserStore((state) => state.isAuthenticated);
    if (!isAuthenticated) return null;
    return <BardexRevealHostInner/>;
}

function BardexRevealHostInner() {
    const navigate = useNavigate();
    const location = useLocation();
    const visible = useDocumentVisible();
    const isGameScreenOpen = useGameUIStore((state) => state.isGameScreenOpen);
    const isRecapOpen = useGameUIStore((state) => state.isRecapOpen);
    const {data, refetch} = usePendingReveals();
    const markRevealed = useMarkRevealed();
    const transitionStart = useBardexTransitionStore((state) => state.start);
    const [active, setActive] = useState<BardexRevealOut | null>(null);
    const handledRef = useRef<Set<number>>(new Set());
    const previousVisible = useRef(visible);
    // Après l'ajout au Bardex, la révélation suivante attend un vrai retour
    // (sortie du profil ou retour au premier plan), jamais pendant la navigation.
    const holdNext = useRef(false);
    const holdSawProfile = useRef(false);
    const holdSawHidden = useRef(false);
    const closeTimerRef = useRef<number | null>(null);

    // Un démontage avant la fin du fondu ne doit pas laisser de navigation ni
    // d'acquittement en attente.
    useEffect(() => () => {
        if (closeTimerRef.current !== null) {
            window.clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
    }, []);

    // Un seul overlay à la fois ; jamais celui déjà en cours, et rien pendant le GameScreen
    // ni par-dessus les stories du récap annuel.
    useEffect(() => {
        if (active || isGameScreenOpen || isRecapOpen) return;
        if (holdNext.current) {
            const onProfile = location.pathname.startsWith('/profile');
            if (onProfile) {
                holdSawProfile.current = true;
                if (!visible) {
                    holdSawHidden.current = true;
                    return;
                }
                // Toujours sur le profil : on attend un retour au premier plan.
                if (!holdSawHidden.current) return;
            } else if (!holdSawProfile.current) {
                // La navigation vers le profil n'est pas encore reflétée.
                return;
            }
            holdNext.current = false;
            holdSawProfile.current = false;
            holdSawHidden.current = false;
        }
        const next = (data ?? []).find((reveal) => !handledRef.current.has(reveal.capture_id));
        if (next) setActive(next);
    }, [data, active, isGameScreenOpen, isRecapOpen, location.pathname, visible]);

    // `visibilitychange` seul, même si le focus fenêtre ne revient pas (iOS).
    useEffect(() => {
        if (visible && !previousVisible.current) void refetch();
        previousVisible.current = visible;
    }, [visible, refetch]);

    // Marque la capture vue une seule fois, que ce soit à la révélation (sceau
    // brisé) ou à l'ajout au Bardex (le bouton 🃏 garde le vol).
    const markRevealedOnce = useCallback((reveal: BardexRevealOut) => {
        if (handledRef.current.has(reveal.capture_id)) return;
        handledRef.current.add(reveal.capture_id);
        markRevealed.mutate(reveal.capture_id);
    }, [markRevealed]);

    const acknowledge = useCallback((reveal: BardexRevealOut) => {
        markRevealedOnce(reveal);
        setActive(null);
    }, [markRevealedOnce]);

    const handleRevealed = useCallback(() => {
        if (!active) return;
        markRevealedOnce(active);
    }, [active, markRevealedOnce]);

    // R13 : la carte révélée devient un élément partagé. On pose le rectangle de
    // départ, on laisse l'overlay s'estomper, puis on navigue vers l'inspecteur
    // où la couche volante rejoindra la carte publiée par la scène.
    const handleAddToBardex = useCallback(
        (from: BardexRect) => {
            if (!active) return;
            const reveal = active;
            const cardId = reveal.bar.id;
            holdNext.current = true;
            holdSawProfile.current = false;
            holdSawHidden.current = false;
            const reduced = prefersReducedMotion();
            if (!reduced) transitionStart(reveal.bar, from);
            // Attendre la fin du fondu de l'overlay (0,3 s ; 0,16 s en
            // mouvement réduit) avant de le démonter : plus de coupure visible.
            if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
            closeTimerRef.current = window.setTimeout(() => {
                closeTimerRef.current = null;
                acknowledge(reveal);
                navigate(`/profile?tab=bardex&card=${encodeURIComponent(cardId)}`);
            }, reduced ? 180 : 320);
        },
        [active, acknowledge, navigate, transitionStart],
    );

    return (
        <>
            {active && !isRecapOpen && (
                <BardexUnlockOverlay
                    key={active.capture_id}
                    reveal={active}
                    onRevealed={handleRevealed}
                    onAddToBardex={handleAddToBardex}
                />
            )}
            <BardexFlightLayer/>
        </>
    );
}
