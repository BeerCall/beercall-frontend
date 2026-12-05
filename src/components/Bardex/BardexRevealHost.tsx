import {useCallback, useEffect, useRef, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useUserStore} from '../../store/useUserStore';
import {useGameUIStore} from '../../store/useGameUIStore';
import {useDocumentVisible} from '../../hooks/useDocumentVisible';
import {useMarkRevealed, usePendingReveals} from '../../hooks/useBardex';
import type {BardexRevealOut} from '../../types/bardex';
import BardexUnlockOverlay from './BardexUnlockOverlay';

/**
 * Monte la cinématique d'ouverture pour chaque capture Bardex en attente.
 * Ne fait rien pour un visiteur non connecté (aucun appel API). Joue les
 * captures une par une et ne rejoue jamais celle affichée ou déjà traitée
 * pendant la session ; refait un point sur les captures au retour au premier plan.
 */
export default function BardexRevealHost() {
    const isAuthenticated = useUserStore((state) => state.isAuthenticated);
    if (!isAuthenticated) return null;
    return <BardexRevealHostInner/>;
}

function BardexRevealHostInner() {
    const navigate = useNavigate();
    const visible = useDocumentVisible();
    const isGameScreenOpen = useGameUIStore((state) => state.isGameScreenOpen);
    const {data, refetch} = usePendingReveals();
    const markRevealed = useMarkRevealed();
    const [active, setActive] = useState<BardexRevealOut | null>(null);
    const handledRef = useRef<Set<number>>(new Set());
    const previousVisible = useRef(visible);

    // Un seul overlay à la fois ; jamais celui déjà en cours, et rien pendant le GameScreen.
    useEffect(() => {
        if (active || isGameScreenOpen) return;
        const next = (data ?? []).find((reveal) => !handledRef.current.has(reveal.capture_id));
        if (next) setActive(next);
    }, [data, active, isGameScreenOpen]);

    // `visibilitychange` seul, même si le focus fenêtre ne revient pas (iOS).
    useEffect(() => {
        if (visible && !previousVisible.current) void refetch();
        previousVisible.current = visible;
    }, [visible, refetch]);

    const acknowledge = useCallback((reveal: BardexRevealOut) => {
        handledRef.current.add(reveal.capture_id);
        markRevealed.mutate(reveal.capture_id);
        setActive(null);
    }, [markRevealed]);

    const handleClose = useCallback(() => {
        if (active) acknowledge(active);
    }, [active, acknowledge]);

    const handleViewBardex = useCallback(() => {
        if (!active) return;
        acknowledge(active);
        navigate('/profile?tab=bardex');
    }, [active, acknowledge, navigate]);

    if (!active) return null;

    return (
        <BardexUnlockOverlay
            key={active.capture_id}
            reveal={active}
            onClose={handleClose}
            onViewBardex={handleViewBardex}
        />
    );
}
