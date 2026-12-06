import {create} from 'zustand';
import type {BarOut} from '../types/bardex';

/** Rectangle viewport (px) d'une carte, mesuré avant la navigation. */
export interface BardexRect {
    left: number;
    top: number;
    width: number;
    height: number;
}

export interface BardexFlight {
    bar: BarOut;
    from: BardexRect;
}

interface BardexTransitionState {
    /** Vol en cours : carte révélée + rectangle de départ. */
    flight: BardexFlight | null;
    /** Identifiant du bar dont la cible a été publiée par l'inspecteur. */
    targetBarId: string | null;
    /** Rectangle cible publié par l'inspecteur du Bardex. */
    targetRect: BardexRect | null;
    /** Dernière carte atterrie : halo bref sur la vignette de la grille. */
    landedBarId: string | null;
    start: (bar: BarOut, from: BardexRect) => void;
    publishTarget: (barId: string, rect: BardexRect) => void;
    finish: (landedBarId?: string) => void;
}

const LANDED_HALO_MS = 1600;

function sameRect(a: BardexRect | null, b: BardexRect): boolean {
    if (!a) return false;
    return (
        Math.abs(a.left - b.left) < 0.5 &&
        Math.abs(a.top - b.top) < 0.5 &&
        Math.abs(a.width - b.width) < 0.5 &&
        Math.abs(a.height - b.height) < 0.5
    );
}

/**
 * Coordination de la transition à élément partagé « carte révélée → inspecteur
 * du Bardex » (R13) : l'overlay pose le rectangle de départ, l'inspecteur publie
 * le rectangle d'arrivée après la navigation, la couche volante anime entre les
 * deux. Le store survit à la navigation, l'overlay non.
 */
export const useBardexTransitionStore = create<BardexTransitionState>((set) => ({
    flight: null,
    targetBarId: null,
    targetRect: null,
    landedBarId: null,
    start: (bar, from) => set({flight: {bar, from}, targetBarId: null, targetRect: null, landedBarId: null}),
    publishTarget: (barId, rect) =>
        set((state) => {
            if (!state.flight || state.flight.bar.id !== barId) return state;
            if (state.targetBarId === barId && sameRect(state.targetRect, rect)) return state;
            return {targetBarId: barId, targetRect: rect};
        }),
    finish: (landedBarId) => {
        set({flight: null, targetBarId: null, targetRect: null, landedBarId: landedBarId ?? null});
        if (landedBarId && typeof window !== 'undefined') {
            window.setTimeout(() => {
                set((state) => (state.landedBarId === landedBarId ? {landedBarId: null} : state));
            }, LANDED_HALO_MS);
        }
    },
}));
