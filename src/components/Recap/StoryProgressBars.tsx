import {useCallback, useEffect, useRef} from 'react';

/** Durée d'affichage par défaut d'une story (auto-avance). */
export const STORY_DURATION_MS = 6000;

interface StoryProgressBarsProps {
    /** Nombre total de stories. */
    count: number;
    /** Story affichée (0-based). */
    activeIndex: number;
    /** Durée propre de la story active. */
    durationMs?: number;
    /** Faux = progression figée (pause, onglet masqué, mouvement réduit). */
    playing: boolean;
    /** Mouvement réduit : barres statiques, aucun minuteur. */
    reducedMotion?: boolean;
    /** Incrémenté pour relancer la story courante (précédent sur la 1re story). */
    restartKey?: number;
    /** Appelé une seule fois quand la story active atteint sa durée. */
    onComplete?: () => void;
    className?: string;
}

/**
 * Barres de progression façon stories.
 *
 * La progression est peinte directement sur les barres via `transform: scaleX`
 * dans une boucle rAF : aucun re-render React à 60 fps, donc les cartes de
 * story ne sont pas réévaluées. Le composant possède son minuteur ; le viewer
 * se contente de lui passer `playing`.
 */
export default function StoryProgressBars({
    count,
    activeIndex,
    durationMs = STORY_DURATION_MS,
    playing,
    reducedMotion = false,
    restartKey = 0,
    onComplete,
    className,
}: StoryProgressBarsProps) {
    const barsRef = useRef<Array<HTMLSpanElement | null>>([]);
    const elapsedRef = useRef(0);
    const frameRef = useRef<number | null>(null);
    const lastTimestampRef = useRef<number | null>(null);
    const onCompleteRef = useRef(onComplete);

    useEffect(() => {
        onCompleteRef.current = onComplete;
    }, [onComplete]);

    const paint = useCallback(
        (activeRatio: number) => {
            const ratio = Math.max(0, Math.min(1, activeRatio));
            barsRef.current.forEach((bar, index) => {
                if (!bar) return;
                const value = index < activeIndex ? 1 : index > activeIndex ? 0 : ratio;
                bar.style.transform = `scaleX(${value})`;
            });
        },
        [activeIndex],
    );

    const stop = useCallback(() => {
        if (frameRef.current !== null) {
            window.cancelAnimationFrame(frameRef.current);
            frameRef.current = null;
        }
        lastTimestampRef.current = null;
    }, []);

    const start = useCallback(() => {
        if (reducedMotion || frameRef.current !== null) return;
        const duration = Math.max(1, durationMs);
        const tick = (timestamp: number) => {
            if (lastTimestampRef.current === null) lastTimestampRef.current = timestamp;
            const delta = timestamp - lastTimestampRef.current;
            lastTimestampRef.current = timestamp;
            elapsedRef.current += delta;
            const ratio = Math.min(1, elapsedRef.current / duration);
            paint(ratio);
            if (ratio >= 1) {
                frameRef.current = null;
                lastTimestampRef.current = null;
                onCompleteRef.current?.();
                return;
            }
            frameRef.current = window.requestAnimationFrame(tick);
        };
        frameRef.current = window.requestAnimationFrame(tick);
    }, [durationMs, paint, reducedMotion]);

    // Nouvelle story / redémarrage : remise à zéro, sans lancer le minuteur.
    useEffect(() => {
        stop();
        elapsedRef.current = 0;
        paint(reducedMotion ? 1 : 0);
        return stop;
    }, [activeIndex, restartKey, durationMs, reducedMotion, paint, stop]);

    // Départ, pause et reprise sans perdre la progression déjà écoulée.
    useEffect(() => {
        if (playing && !reducedMotion) start();
        else stop();
    }, [playing, reducedMotion, activeIndex, restartKey, start, stop]);

    return (
        <div className={className ?? 'flex items-center gap-1.5'} aria-hidden="true">
            {Array.from({length: count}, (_, index) => (
                <span
                    key={index}
                    className="h-1 flex-1 overflow-hidden rounded-full bg-white/30"
                >
                    <span
                        ref={(element) => {
                            barsRef.current[index] = element;
                        }}
                        className="block h-full w-full origin-left rounded-full bg-white"
                        style={{transform: 'scaleX(0)'}}
                    />
                </span>
            ))}
        </div>
    );
}
