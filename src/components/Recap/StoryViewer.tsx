import {
    useCallback,
    useEffect,
    useId,
    useRef,
    useState,
    type MouseEvent as ReactMouseEvent,
    type PointerEvent as ReactPointerEvent,
    type ReactNode,
} from 'react';
import {motion as Motion, useReducedMotion} from 'framer-motion';
import {Pause, Play, X} from 'lucide-react';
import StoryFrame from './StoryFrame';
import StoryProgressBars, {STORY_DURATION_MS} from './StoryProgressBars';
import {useDocumentVisible} from '../../hooks/useDocumentVisible';
import {useFocusTrap} from '../../hooks/useFocusTrap';
import {useScreenEdgeColors} from '../../lib/screenEdgeColors';

export {STORY_DURATION_MS};

/** Contexte transmis à la carte d'une story. */
export interface StoryRenderContext {
    /** `prefers-reduced-motion` : aucune animation de mouvement. */
    reducedMotion: boolean;
}

/**
 * Une story du récap. R3 déclare ses cartes avec cette interface :
 *
 * ```tsx
 * const story: StoryDefinition = {
 *   id: 'best_friends',
 *   title: 'Tes meilleurs potes',
 *   accent: '#F59E0B',
 *   render: ({reducedMotion}) => <BestFriendsCard data={recap.best_friends} reducedMotion={reducedMotion}/>,
 * };
 * ```
 *
 * `interactive: true` retire les zones de tap plein écran : la carte peut
 * alors contenir ses propres boutons (carte finale, « Réessayer »…).
 */
export interface StoryDefinition {
    /** Identifiant stable (sert aussi de clé de remontage de la carte). */
    id: string;
    title: ReactNode;
    subtitle?: string;
    /** Couleur d'accent du fond, `#RRGGBB`. */
    accent?: string;
    /** Durée d'auto-avance propre à cette story. */
    durationMs?: number;
    /** Désactive les zones de tap pour rendre les boutons de la carte cliquables. */
    interactive?: boolean;
    render: (context: StoryRenderContext) => ReactNode;
}

export interface StoryViewerProps {
    stories: StoryDefinition[];
    /** Fermeture demandée (croix, Échap, swipe vers le bas). */
    onClose: () => void;
    /** Sélecteurs additionnels de la seconde rangée (année, squad, retour). */
    headerSelectors?: ReactNode;
    closeLabel?: string;
}

function clampIndex(value: number, length: number): number {
    if (length <= 0) return 0;
    return Math.max(0, Math.min(length - 1, value));
}

/**
 * Moteur de stories plein écran.
 *
 * - tap 30 % gauche = précédent, 70 % droite = suivant ;
 * - maintien > 200 ms = pause, relâcher = reprise ;
 * - swipe vers le bas (> 110 px ou vélocité > 700) = fermer ;
 * - auto-avance 6 s par défaut, pausable et figée quand l'onglet est masqué ;
 * - Esc / ← / → au clavier, espace = pause ;
 * - `prefers-reduced-motion` : pas d'auto-avance, fondu simple.
 */
export default function StoryViewer({
    stories,
    onClose,
    headerSelectors,
    closeLabel = 'Fermer le récap',
}: StoryViewerProps) {
    const prefersReducedMotion = useReducedMotion() ?? false;
    const visible = useDocumentVisible();
    useScreenEdgeColors({top: '#020617', bottom: '#020617'});

    const [index, setIndex] = useState(0);
    const [pauseRequested, setPauseRequested] = useState(false);
    const [holdPaused, setHoldPaused] = useState(false);
    const [restartKey, setRestartKey] = useState(0);

    const dialogRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);
    const holdTimerRef = useRef<number | null>(null);
    const holdActiveRef = useRef(false);
    const suppressTapUntilRef = useRef(0);
    const titleId = useId();

    const lastIndex = stories.length - 1;
    // Ancre par identifiant : quand la liste change (classements qui arrivent
    // après « Réessayer », autre squad), on garde la story affichée au lieu de
    // suivre l'index numérique, qui glisse dès que des stories s'insèrent avant
    // la fin.
    const [anchorId, setAnchorId] = useState<string | null>(null);
    const anchorIndex = anchorId === null ? -1 : stories.findIndex((item) => item.id === anchorId);
    if (anchorId !== null && anchorIndex < 0) {
        // Ancre disparue : on la remplace immédiatement pour ne jamais re-sauter
        // dessus plus tard. Repli : première story de classement restante, sinon
        // la carte finale, sinon l'index borné. Réglage d'état pendant le rendu,
        // gardé et convergent (pas d'effet, pas de boucle de rendu).
        const fallbackId =
            stories.find((item) => item.id.startsWith('squad_'))?.id ??
            stories.find((item) => item.id === 'final')?.id ??
            null;
        const fallbackIndex =
            fallbackId === null
                ? clampIndex(index, stories.length)
                : stories.findIndex((item) => item.id === fallbackId);
        setAnchorId(fallbackId);
        setIndex(fallbackIndex);
    }
    const currentIndex = anchorIndex >= 0 ? anchorIndex : clampIndex(index, stories.length);
    const story = stories[currentIndex];

    const close = useCallback(() => {
        onClose();
    }, [onClose]);

    useFocusTrap(dialogRef, {
        active: stories.length > 0,
        onEscape: close,
        initialFocusRef: closeRef,
        initialFocusDelay: 30,
    });

    const goTo = useCallback(
        (target: number) => {
            if (target < 0) {
                setRestartKey((key) => key + 1);
                return;
            }
            if (target > lastIndex) return;
            setAnchorId(stories[target]?.id ?? null);
            setIndex(target);
            setHoldPaused(false);
        },
        [lastIndex, stories],
    );

    const next = useCallback(() => goTo(currentIndex + 1), [currentIndex, goTo]);
    const prev = useCallback(() => goTo(currentIndex - 1), [currentIndex, goTo]);

    const handleProgressComplete = useCallback(() => {
        goTo(currentIndex + 1);
    }, [currentIndex, goTo]);

    const togglePause = useCallback(() => {
        if (prefersReducedMotion) return;
        setPauseRequested((paused) => !paused);
    }, [prefersReducedMotion]);

    const playing =
        !prefersReducedMotion && visible && !pauseRequested && !holdPaused;

    // Clavier : Échap est géré par le piège à focus, les flèches et l'espace ici.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented) return;
            const target = event.target;
            const inFormControl =
                target instanceof HTMLElement &&
                (target.tagName === 'SELECT' ||
                    target.tagName === 'INPUT' ||
                    target.tagName === 'TEXTAREA' ||
                    target.isContentEditable);
            // Le sélecteur d'année et les champs gardent leurs flèches/espace natifs.
            if (inFormControl) return;
            if (event.key === 'ArrowRight') {
                event.preventDefault();
                next();
            } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                prev();
            } else if (event.key === ' ' || event.key === 'Spacebar') {
                // Espace sur un bouton doit activer le bouton, pas la pause.
                if (
                    target instanceof HTMLElement &&
                    target.closest('button, a, [role="button"]')
                ) {
                    return;
                }
                event.preventDefault();
                togglePause();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [next, prev, togglePause]);

    const clearHoldTimer = useCallback(() => {
        if (holdTimerRef.current !== null) {
            window.clearTimeout(holdTimerRef.current);
            holdTimerRef.current = null;
        }
    }, []);

    const releaseHold = useCallback(() => {
        clearHoldTimer();
        if (holdActiveRef.current) {
            holdActiveRef.current = false;
            setHoldPaused(false);
            // Un appui long ne doit pas déclencher aussi la navigation du tap.
            suppressTapUntilRef.current = Date.now() + 350;
        }
    }, [clearHoldTimer]);

    useEffect(() => () => clearHoldTimer(), [clearHoldTimer]);

    const onZonePointerDown = useCallback(
        (event: ReactPointerEvent<HTMLDivElement>) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            if (!event.isPrimary) return;
            holdActiveRef.current = false;
            clearHoldTimer();
            holdTimerRef.current = window.setTimeout(() => {
                holdTimerRef.current = null;
                holdActiveRef.current = true;
                setHoldPaused(true);
                suppressTapUntilRef.current = Date.now() + 600;
            }, 200);
        },
        [clearHoldTimer],
    );

    const onZonePointerUp = useCallback(() => {
        releaseHold();
    }, [releaseHold]);

    const onZonePointerCancel = useCallback(() => {
        clearHoldTimer();
        holdActiveRef.current = false;
        setHoldPaused(false);
    }, [clearHoldTimer]);

    const handleTap = useCallback(
        (direction: 'prev' | 'next') => {
            if (Date.now() < suppressTapUntilRef.current) return;
            if (direction === 'prev') prev();
            else next();
        },
        [next, prev],
    );

    // Dernier filet : un clic issu d'un appui long ne navigue jamais.
    const onClickCapture = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
        if (Date.now() < suppressTapUntilRef.current) {
            event.preventDefault();
            event.stopPropagation();
        }
    }, []);

    if (!story) return null;

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="fixed inset-0 z-[170] h-[100dvh] w-full touch-none select-none overflow-hidden overscroll-none bg-slate-950 [-webkit-touch-callout:none]"
            style={{touchAction: 'none'}}
        >
            <Motion.div
                className="h-full w-full"
                initial={{opacity: 0}}
                animate={{opacity: 1}}
                transition={{duration: prefersReducedMotion ? 0.12 : 0.22, ease: 'easeOut'}}
                drag="y"
                dragDirectionLock
                dragConstraints={{top: 0, bottom: 0}}
                dragElastic={0.35}
                onDragStart={() => {
                    // Le drag capture le pointeur : le relâchement de la zone de
                    // tap ne sera pas reçu, donc on purge ici le maintien.
                    clearHoldTimer();
                    holdActiveRef.current = false;
                    setHoldPaused(false);
                }}
                onDragEnd={(_, info) => {
                    clearHoldTimer();
                    holdActiveRef.current = false;
                    setHoldPaused(false);
                    suppressTapUntilRef.current = Date.now() + 300;
                    if (info.offset.y > 110 || info.velocity.y > 700) close();
                }}
            >
                <StoryFrame
                    title={story.title}
                    titleId={titleId}
                    subtitle={story.subtitle}
                    accent={story.accent}
                    progress={
                        <StoryProgressBars
                            count={stories.length}
                            activeIndex={currentIndex}
                            durationMs={story.durationMs ?? STORY_DURATION_MS}
                            playing={playing}
                            reducedMotion={prefersReducedMotion}
                            restartKey={restartKey}
                            onComplete={handleProgressComplete}
                        />
                    }
                    headerActions={
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={togglePause}
                                disabled={prefersReducedMotion}
                                aria-pressed={pauseRequested}
                                aria-label={
                                    prefersReducedMotion
                                        ? 'Lecture automatique désactivée'
                                        : pauseRequested
                                            ? 'Reprendre la lecture'
                                            : 'Mettre en pause'
                                }
                                title={
                                    prefersReducedMotion
                                        ? 'Mouvement réduit : navigation manuelle'
                                        : pauseRequested
                                            ? 'Reprendre la lecture'
                                            : 'Mettre en pause'
                                }
                                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition motion-safe:active:scale-95 hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 disabled:opacity-40"
                            >
                                {pauseRequested ? (
                                    <Play className="h-5 w-5" aria-hidden="true"/>
                                ) : (
                                    <Pause className="h-5 w-5" aria-hidden="true"/>
                                )}
                            </button>
                            <button
                                ref={closeRef}
                                type="button"
                                onClick={close}
                                aria-label={closeLabel}
                                title={closeLabel}
                                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition motion-safe:active:scale-95 hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                            >
                                <X className="h-5 w-5" aria-hidden="true"/>
                            </button>
                        </div>
                    }
                    headerSelectors={headerSelectors}
                    overlay={
                        !story.interactive ? (
                            <div
                                className="absolute inset-0 z-20 flex"
                                onPointerDown={onZonePointerDown}
                                onPointerUp={onZonePointerUp}
                                onPointerCancel={onZonePointerCancel}
                                onPointerLeave={onZonePointerUp}
                                onClickCapture={onClickCapture}
                            >
                                <button
                                    type="button"
                                    aria-label="Story précédente"
                                    onClick={() => handleTap('prev')}
                                    className="h-full w-[30%] cursor-pointer rounded-l-2xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-300/80"
                                />
                                <button
                                    type="button"
                                    aria-label="Story suivante"
                                    onClick={() => handleTap('next')}
                                    className="h-full w-[70%] cursor-pointer rounded-r-2xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-300/80"
                                />
                            </div>
                        ) : undefined
                    }
                >
                    <div key={story.id} className="flex min-h-0 flex-1 flex-col">
                        {story.render({reducedMotion: prefersReducedMotion})}
                    </div>
                </StoryFrame>
            </Motion.div>
        </div>
    );
}
