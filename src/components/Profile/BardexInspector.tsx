import {useCallback, useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import type {PointerEvent as ReactPointerEvent} from 'react';
import {useReducedMotion} from 'framer-motion';
import {useBardexBarStats} from '../../hooks/useBardex';
import {useBardexTransitionStore} from '../../store/useBardexTransitionStore';
import {gradientStyle} from '../../lib/bardex';
import type {
    BarRarity,
    BardexBarStatsOut,
    BardexCardOut,
    BardexPodiumEntry,
} from '../../types/bardex';

interface BardexInspectorProps {
    card: BardexCardOut | null;
    isLoading: boolean;
    isError: boolean;
    isOwnProfile: boolean;
}

interface RaritySceneStyle {
    /** Cadre extérieur (5 px) de la vitrine mobile. */
    frame: string;
    /** Tranche de la carte (vitrine `card-thickness`). */
    edge: string;
    /** Fond intérieur du recto. */
    innerBg: string;
    /** Pastille de rareté du recto. */
    pill: string;
    /** Reflet prismatique réservé aux raretés hautes. */
    hasPrism: boolean;
}

/** Cadres de la vitrine `_bardex-sandbox/index.html` (RARITY_STYLES). */
const RARITY_SCENE: Record<BarRarity, RaritySceneStyle> = {
    common: {
        frame: 'bg-gradient-to-br from-slate-300 via-slate-400 to-slate-500',
        edge: 'bg-slate-500',
        innerBg: 'bg-white',
        pill: 'bg-slate-800 text-white',
        hasPrism: false,
    },
    rare: {
        frame: 'bg-gradient-to-br from-cyan-400 via-sky-500 to-blue-600',
        edge: 'bg-cyan-700',
        innerBg: 'bg-gradient-to-b from-cyan-50 via-white to-sky-50/50',
        pill: 'bg-cyan-600 text-white',
        hasPrism: false,
    },
    epic: {
        frame: 'bg-gradient-to-br from-purple-400 via-fuchsia-500 to-indigo-600',
        edge: 'bg-purple-700',
        innerBg: 'bg-gradient-to-b from-purple-50 via-white to-fuchsia-50/60',
        pill: 'bg-purple-700 text-white',
        hasPrism: true,
    },
    legendary: {
        frame: 'bg-gradient-to-br from-amber-300 via-yellow-400 to-orange-500',
        edge: 'bg-amber-600',
        innerBg: 'bg-gradient-to-b from-amber-50 via-white to-amber-50',
        pill: 'bg-slate-950 text-amber-300',
        hasPrism: true,
    },
};

const RARITY_ACCENT: Record<BarRarity, string> = {
    common: '#94A3B8',
    rare: '#22D3EE',
    epic: '#C084FC',
    legendary: '#FBBF24',
};

const PODIUM_LABELS = ['👑 MAIRE', '🥈 PILIER', '🥉 SOLDAT'];

/**
 * Carte dessinée à la taille de la vitrine mobile (`#mobile-workspace`) puis
 * mise à l'échelle selon la place disponible : les proportions des textes et
 * des cadres restent celles de la vitrine (R6/F-4).
 */
const CARD_WIDTH = 176;
const CARD_HEIGHT = 248;
const CARD_MIN_SCALE = 0.4;
const CARD_MAX_SCALE = 1.6;
/**
 * Marge réservée autour de la carte pour son flottement (translate -5 px), son
 * ombre portée (12 px) et la projection des coins à l'inclinaison maximale
 * (≈ 19 px) : la carte ne passe jamais sous la barre d'onglets.
 */
const CARD_H_MARGIN = 8;
const CARD_V_MARGIN = 64;
/** Seuil au-delà duquel un appui devient un glissement (capture du pointeur). */
const DRAG_THRESHOLD = 8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function statValue(value: number | undefined): string {
    return typeof value === 'number' ? String(value) : '–';
}

/**
 * Scène du Bardex alignée sur la vitrine « Vue Mobile iPhone » (R6) : carte
 * centrée avec les cadres/ombres par rareté, perspective et inclinaison au
 * doigt. Un tap retourne la carte (recto ↔ verso « PODIUM PILIERS »).
 */
export default function BardexInspector({card, isLoading, isError, isOwnProfile}: BardexInspectorProps) {
    // Stats publiques du bar sélectionné : recto (VIS./SOL.) et verso (podium).
    const statsQuery = useBardexBarStats(card?.id ?? null);

    if (isLoading) {
        return (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-beer border-t-transparent"/>
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                    Chargement du Bardex…
                </p>
            </div>
        );
    }

    if (isError) {
        return (
            <div className="flex h-full w-full items-center justify-center px-6 text-center">
                <p className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                    Scène indisponible
                </p>
            </div>
        );
    }

    if (!card) {
        return (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center">
                <span aria-hidden="true" className="text-3xl">🍺</span>
                <p className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                    Aucune carte à inspecter
                </p>
                {isOwnProfile && (
                    <p className="max-w-[240px] text-[10px] font-bold text-gray-400">
                        Capture un bar pour découvrir ta première carte.
                    </p>
                )}
            </div>
        );
    }

    return (
        <section
            aria-label={`Carte ${card.name}`}
            className="relative flex h-full w-full items-center justify-center px-4"
        >
            {/* `key` remet la carte au recto à chaque changement de sélection. */}
            <BardexShowcaseScene
                key={card.id}
                card={card}
                stats={statsQuery.data ?? null}
                statsLoading={statsQuery.isLoading}
                statsError={statsQuery.isError}
                isOwnProfile={isOwnProfile}
            />
        </section>
    );
}

interface BardexShowcaseSceneProps {
    card: BardexCardOut;
    stats: BardexBarStatsOut | null;
    statsLoading: boolean;
    statsError: boolean;
    isOwnProfile: boolean;
}

interface DragState {
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    captured: boolean;
}

/**
 * Carte 3D de la scène : cadre par rareté, ombre au sol, reflet holographique
 * et retournement au tap. Les transformations sont appliquées par refs pour ne
 * pas re-rendre React à chaque mouvement du doigt (vitrine l.1050+).
 */
function BardexShowcaseScene({card, stats, statsLoading, statsError, isOwnProfile}: BardexShowcaseSceneProps) {
    const reduceMotion = useReducedMotion() ?? false;
    const [flipped, setFlipped] = useState(false);
    const [imageFailed, setImageFailed] = useState(false);

    const stageRef = useRef<HTMLDivElement>(null);
    const frameRef = useRef<HTMLDivElement>(null);
    const scaleRef = useRef<HTMLDivElement>(null);
    const tiltRef = useRef<HTMLDivElement>(null);
    const holoRef = useRef<HTMLDivElement>(null);
    const prismRef = useRef<HTMLDivElement>(null);
    const backHoloRef = useRef<HTMLDivElement>(null);
    const shadowRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<DragState | null>(null);
    const suppressClickRef = useRef(false);
    const suppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Transition à élément partagé : la scène publie le rectangle de sa carte
    // pour que la carte révélée vienne s'y fondre (R13).
    const publishTarget = useBardexTransitionStore((state) => state.publishTarget);
    const flightBarId = useBardexTransitionStore((state) => state.flight?.bar.id ?? null);

    const faceIdBase = useId();
    const frontFaceId = `${faceIdBase}-front`;
    const backFaceId = `${faceIdBase}-back`;

    const scene = RARITY_SCENE[card.rarity] ?? RARITY_SCENE.common;
    const accent = RARITY_ACCENT[card.rarity] ?? RARITY_ACCENT.common;
    const illustration = card.captured ? card.artwork_url ?? card.thumb_url ?? null : null;
    const showIllustration = Boolean(illustration) && !imageFailed;
    const concept = (card.captured ? card.concept_title : null) ?? card.type;
    const addressLine = card.address
        ? `${card.address}${card.district ? ` • ${card.district}` : ''}`
        : `${card.district ?? card.city}, ${card.city}`;
    const podium = stats?.podium.slice(0, 3) ?? [];
    const mayorName = stats?.podium[0]?.username ?? null;
    // `my_visits` compte toujours les visites du lecteur : sur le profil d'un
    // autre membre, « TES VIS. » lève l'ambiguïté (S-4).
    const visitsLabel = isOwnProfile ? 'VIS.' : 'TES VIS.';

    // Mise à l'échelle de la carte 176×248 dans l'espace disponible, en
    // réservant la marge du flottement et de l'ombre (R11).
    useLayoutEffect(() => {
        const stage = stageRef.current;
        const frame = frameRef.current;
        const scaler = scaleRef.current;
        if (!stage || !frame || !scaler) return;
        const update = () => {
            const availableWidth = stage.clientWidth;
            const availableHeight = stage.clientHeight;
            if (availableWidth <= 0 || availableHeight <= 0) return;
            const next = clamp(
                Math.min(
                    (availableWidth - CARD_H_MARGIN * 2) / CARD_WIDTH,
                    (availableHeight - CARD_V_MARGIN) / CARD_HEIGHT,
                ),
                CARD_MIN_SCALE,
                CARD_MAX_SCALE,
            );
            scaler.style.transform = `scale(${next})`;
            frame.style.width = `${CARD_WIDTH * next}px`;
            frame.style.height = `${CARD_HEIGHT * next}px`;
            const rect = frame.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                publishTarget(card.id, {
                    left: rect.left,
                    top: rect.top,
                    width: rect.width,
                    height: rect.height,
                });
            }
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(stage);
        return () => observer.disconnect();
    }, [card.id, publishTarget]);

    // Si la scène était déjà montée quand le vol démarre (révélation depuis le
    // profil), elle republie sa cible pour ne pas attendre un redimensionnement.
    useEffect(() => {
        if (flightBarId !== card.id) return undefined;
        const frame = frameRef.current;
        if (!frame) return undefined;
        const raf = window.requestAnimationFrame(() => {
            const rect = frame.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                publishTarget(card.id, {
                    left: rect.left,
                    top: rect.top,
                    width: rect.width,
                    height: rect.height,
                });
            }
        });
        return () => window.cancelAnimationFrame(raf);
    }, [flightBarId, card.id, publishTarget]);

    // Le minuteur anti-click d'un glissement ne doit pas survivre au démontage.
    useEffect(() => {
        return () => {
            if (suppressTimerRef.current !== null) {
                clearTimeout(suppressTimerRef.current);
                suppressTimerRef.current = null;
            }
        };
    }, []);

    const applyTilt = useCallback(
        (rotateX: number, rotateY: number, resetting = false) => {
            const tilt = tiltRef.current;
            if (tilt) {
                tilt.style.transition = resetting
                    ? 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'transform 0.12s cubic-bezier(0.2, 0.8, 0.2, 1)';
                tilt.style.transform = `rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
            }
            // Ombre au sol et reflets : formules de la vitrine (`apply3DTransform`).
            if (shadowRef.current) {
                const shiftX = -rotateY * 0.65;
                const scale = 1 - Math.abs(rotateX) * 0.004;
                shadowRef.current.style.transform = `translateX(${shiftX}px) scale(${scale})`;
            }
            const mx = clamp(50 + rotateY * 1.8, 0, 100);
            const my = clamp(50 - rotateX * 1.8, 0, 100);
            const foilAngle = 115 + rotateY * 1.4;
            const intensity = Math.min(0.86, 0.32 + (Math.abs(rotateX) + Math.abs(rotateY)) * 0.015);
            if (holoRef.current) {
                holoRef.current.style.setProperty('--bardex-mx', `${mx}%`);
                holoRef.current.style.setProperty('--bardex-my', `${my}%`);
                // La carte non capturée garde un reflet plus discret.
                holoRef.current.style.opacity = String(card.captured ? intensity : intensity * 0.62);
            }
            if (prismRef.current) {
                prismRef.current.style.setProperty('--bardex-mx', `${mx}%`);
                prismRef.current.style.setProperty('--bardex-my', `${my}%`);
                prismRef.current.style.setProperty('--bardex-foil-angle', `${foilAngle}deg`);
                prismRef.current.style.opacity = String(Math.min(0.66, intensity * 0.76));
            }
            if (backHoloRef.current) {
                backHoloRef.current.style.setProperty('--bardex-mx', `${100 - mx}%`);
                backHoloRef.current.style.setProperty('--bardex-my', `${my}%`);
            }
        },
        [card.captured],
    );

    // Retour élastique au repos et reprise du flottement (vitrine `resetTilt`).
    const resetTilt = useCallback(() => {
        dragRef.current = null;
        if (!reduceMotion) tiltRef.current?.classList.add('bardex-card-float');
        applyTilt(0, 0, true);
    }, [applyTilt, reduceMotion]);

    // Glissé : la rotation suit le déplacement depuis le point d'appui, y
    // compris hors de la carte grâce aux écouteurs `window` posés plus bas.
    const moveDrag = useCallback(
        (event: PointerEvent) => {
            if (reduceMotion) return;
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;
            if (!drag.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
                drag.moved = true;
                // Capture seulement au-delà du seuil : un appui simple doit
                // laisser le `click` atteindre le bouton de retournement (F-2).
                const tilt = tiltRef.current;
                // Pour le tactile, la capture implicite et les écouteurs `window`
                // suffisent ; on ne la déplace que pour la souris.
                if (tilt && event.pointerType === 'mouse') {
                    try {
                        tilt.setPointerCapture(event.pointerId);
                        drag.captured = true;
                    } catch {
                        // Le pointeur a pu être relâché entre le move et la capture.
                    }
                }
            }
            applyTilt(clamp(-dy * 0.45, -35, 35), clamp(dx * 0.55, -52, 52));
        },
        [applyTilt, reduceMotion],
    );

    const endDrag = useCallback(
        (event: PointerEvent) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            const wasDrag = drag.moved;
            const tilt = tiltRef.current;
            drag.captured = false;
            if (tilt?.hasPointerCapture(drag.pointerId)) {
                tilt.releasePointerCapture(drag.pointerId);
            }
            resetTilt();
            if (!wasDrag) return;
            // Un glissement ne doit pas déclencher le retournement au relâchement.
            suppressClickRef.current = true;
            if (suppressTimerRef.current !== null) clearTimeout(suppressTimerRef.current);
            suppressTimerRef.current = setTimeout(() => {
                suppressClickRef.current = false;
                suppressTimerRef.current = null;
            }, 350);
        },
        [resetTilt],
    );

    useEffect(() => {
        if (reduceMotion) return undefined;
        // Relâchement perdu (souris sortie de la fenêtre) : le mouvement sans bouton termine le glissé.
        const onPointerMove = (event: PointerEvent) =>
            event.pointerType === 'mouse' && event.buttons === 0 ? endDrag(event) : moveDrag(event);
        const onPointerEnd = (event: PointerEvent) => endDrag(event);
        window.addEventListener('pointermove', onPointerMove, {passive: true});
        window.addEventListener('pointerup', onPointerEnd);
        window.addEventListener('pointercancel', onPointerEnd);
        return () => {
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerEnd);
            window.removeEventListener('pointercancel', onPointerEnd);
        };
    }, [endDrag, moveDrag, reduceMotion]);

    const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (reduceMotion) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (dragRef.current) return;
        // Le flottement est suspendu tant que le doigt est posé (vitrine).
        tiltRef.current?.classList.remove('bardex-card-float');
        dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            moved: false,
            captured: false,
        };
    };

    // Survol souris (desktop) : inclinaison légère sans appui (vitrine
    // `attachCard3DEvents`).
    const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (reduceMotion || dragRef.current || event.pointerType !== 'mouse') return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const px = (event.clientX - rect.left) / rect.width - 0.5;
        const py = (event.clientY - rect.top) / rect.height - 0.5;
        tiltRef.current?.classList.remove('bardex-card-float');
        applyTilt(clamp(-py * 30, -20, 20), clamp(px * 36, -24, 24));
    };

    const handlePointerLeave = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.pointerType !== 'mouse' || dragRef.current) return;
        resetTilt();
    };

    // iOS capture implicitement le doigt sur le bouton enfant : quand la carte
    // reprend la capture, le `lostpointercapture` du bouton remonte jusqu'ici et
    // ne doit pas interrompre le glissé. Seule la perte de NOTRE capture compte.
    const handleLostPointerCapture = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.target !== event.currentTarget) return;
        if (dragRef.current?.captured) resetTilt();
    };

    const toggleFlip = () => {
        if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
        }
        setFlipped((value) => !value);
    };

    const frontFace = (
        <div
            id={frontFaceId}
            aria-hidden={flipped}
            className={`absolute inset-0 overflow-hidden rounded-[20px] p-[5px] shadow-[0_20px_42px_rgba(15,23,42,0.26)] ${scene.frame}`}
            style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'translateZ(3px)',
            }}
        >
            <div className={`relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[15px] p-2 ${scene.innerBg}`}>
                <div className="relative z-10 flex items-center justify-between gap-1">
                    <span className={`rounded-md px-1.5 py-0.5 text-[7.5px] font-black uppercase tracking-wider shadow-sm ${scene.pill}`}>
                        {card.rarity_label}
                    </span>
                    <span className="text-[9px] font-black text-slate-400">{card.dex_num}</span>
                </div>

                <div
                    className="relative my-1 flex h-[118px] w-full flex-col justify-between overflow-hidden rounded-xl border border-black/15 p-1.5 shadow-inner"
                    style={gradientStyle(card.gradient)}
                >
                    {showIllustration && illustration ? (
                        <>
                            <img
                                src={illustration}
                                alt={`Illustration de la carte ${card.name}`}
                                draggable={false}
                                loading="lazy"
                                decoding="async"
                                className="absolute inset-0 h-full w-full object-cover"
                                onError={() => setImageFailed(true)}
                            />
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/75 via-black/25 to-transparent"/>
                        </>
                    ) : (
                        <>
                            <div
                                aria-hidden="true"
                                className="absolute inset-0 opacity-35"
                                style={{background: `radial-gradient(circle at 50% 45%, ${accent}, transparent 72%)`}}
                            />
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 pb-1 text-center">
                                <span
                                    aria-hidden="true"
                                    className="text-4xl drop-shadow-[0_8px_16px_rgba(15,23,42,0.45)]"
                                >
                                    {card.icon}
                                </span>
                                <span aria-hidden="true" className="text-[10px] font-black tracking-[0.25em] text-white/85">
                                    ???
                                </span>
                            </div>
                            <span className="sr-only">Illustration non dévoilée du bar {card.name}</span>
                        </>
                    )}

                    <div className="relative z-10 flex items-start justify-between gap-1">
                        <span className="rounded-full bg-black/45 px-1.5 py-0.5 text-[6.5px] font-black uppercase tracking-wider text-amber-300 backdrop-blur-sm">
                            {showIllustration ? '✨ 3D' : '🎨 Concept'}
                        </span>
                        <span className="max-w-[62%] truncate rounded-full bg-black/50 px-1.5 py-0.5 text-[6.5px] font-extrabold text-white backdrop-blur-sm">
                            {card.district ?? card.city}
                        </span>
                    </div>

                    <div className="relative z-10">
                        <span className="inline-block max-w-full truncate rounded-md bg-black/55 px-1.5 py-0.5 text-[7px] font-extrabold text-white backdrop-blur-sm">
                            {card.icon} {concept}
                        </span>
                    </div>
                </div>

                <div className="relative z-10">
                    <div
                        className="truncate text-[12.5px] font-black uppercase italic leading-tight text-slate-900"
                        title={card.name}
                    >
                        {card.name}
                    </div>
                    <div className="mt-0.5 truncate text-[8px] font-bold text-slate-500">
                        {card.icon} {card.type}
                        {card.captured && mayorName ? ` • 👑 ${mayorName}` : ''}
                    </div>
                </div>

                <div className="relative z-10 mt-1 grid grid-cols-2 gap-1.5 border-t border-slate-200/80 pt-1">
                    <div className="min-w-0 truncate whitespace-nowrap rounded-lg bg-slate-900 px-1 py-1 text-center text-[8.5px] font-extrabold text-white">
                        🔥 {statValue(stats?.my_visits)} {visitsLabel}
                    </div>
                    <div className="min-w-0 truncate whitespace-nowrap rounded-lg bg-amber-100 px-1 py-1 text-center text-[8.5px] font-extrabold text-amber-800">
                        👥 {statValue(stats?.total_visitors)} SOL.
                    </div>
                </div>

                <div
                    ref={holoRef}
                    aria-hidden="true"
                    className="bardex-holo z-20 rounded-[15px]"
                    style={{opacity: card.captured ? 0.42 : 0.26}}
                />
                {card.captured && scene.hasPrism && (
                    <div ref={prismRef} aria-hidden="true" className="bardex-holo-prism z-20 rounded-[15px]"/>
                )}
            </div>
        </div>
    );

    const backFace = (
        <div
            id={backFaceId}
            aria-hidden={!flipped}
            className={`absolute inset-0 overflow-hidden rounded-[20px] p-[5px] shadow-[0_20px_42px_rgba(15,23,42,0.3)] ${scene.frame}`}
            style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                // Sans mouvement réduit, la face arrière est retournée ; en mode
                // réduit (fondu), elle doit rester droite pour être visible (F-1).
                transform: reduceMotion ? 'none' : 'rotateY(180deg) translateZ(3px)',
            }}
        >
            <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[15px] bg-[#0F172A] p-2.5 text-white">
                <div aria-hidden="true" className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-amber-500/15 blur-xl"/>

                <div className="relative z-10 flex items-center justify-between gap-1">
                    <span className="text-[8px] font-extrabold uppercase tracking-widest text-amber-400">
                        PODIUM PILIERS
                    </span>
                    <span className="text-[9px] font-black text-slate-400">{card.dex_num}</span>
                </div>

                <div className="relative z-10 min-w-0">
                    <div className="truncate text-xs font-black uppercase italic text-white" title={card.name}>
                        {card.name}
                    </div>
                    <div className="mt-0.5 truncate text-[8px] font-semibold text-amber-300/90">
                        ✨ {concept}
                    </div>
                    <div className="mt-0.5 truncate text-[8px] font-semibold text-slate-300">
                        📍 {addressLine}
                    </div>
                    <div className="mt-0.5 truncate text-[8px] font-mono text-slate-400">
                        +{card.reward_pills} 💊
                    </div>
                </div>

                <div className="relative z-10 my-1 space-y-0.5">
                    <PodiumList podium={podium} isLoading={statsLoading} isError={statsError}/>
                </div>

                <div aria-hidden="true" className="bardex-holo z-20 rounded-[15px]" ref={backHoloRef} style={{opacity: 0.22}}/>
            </div>
        </div>
    );

    return (
        <>
            <p className="sr-only" role="status" aria-live="polite">
                {flipped ? 'Verso PODIUM PILIERS affiché' : 'Recto de la carte affiché'}
            </p>

            <div ref={stageRef} className="relative flex h-full w-full items-center justify-center">
                <div
                    ref={frameRef}
                    className="relative shrink-0"
                    style={{width: CARD_WIDTH, height: CARD_HEIGHT}}
                >
                    <div
                        ref={scaleRef}
                        className="absolute left-0 top-0"
                        style={{
                            width: CARD_WIDTH,
                            height: CARD_HEIGHT,
                            transformOrigin: 'top left',
                            perspective: '1100px',
                            transformStyle: 'preserve-3d',
                        }}
                    >
                        <div
                            ref={tiltRef}
                            className={`relative h-full w-full cursor-grab touch-none select-none active:cursor-grabbing ${reduceMotion ? '' : 'bardex-card-float'}`}
                            style={{transformStyle: 'preserve-3d'}}
                            onPointerDown={handlePointerDown}
                            // Sans cela, Chromium lance le glisser-déposer natif de l'illustration
                            // au premier mouvement et émet `pointercancel`, ce qui annule le glissé.
                            onDragStart={(event) => event.preventDefault()}
                            onPointerMove={handlePointerMove}
                            onPointerLeave={handlePointerLeave}
                            onLostPointerCapture={handleLostPointerCapture}
                        >
                            {/* Tranche de la carte (vitrine `card-thickness`). */}
                            <div
                                aria-hidden="true"
                                className={`pointer-events-none absolute inset-0 rounded-[20px] ${scene.edge}`}
                                style={{transform: 'translateZ(0px)'}}
                            />

                            <button
                                type="button"
                                onClick={toggleFlip}
                                aria-label={`${flipped ? 'Afficher le recto' : 'Afficher le verso'} de la carte ${card.name}`}
                                aria-pressed={flipped}
                                aria-describedby={flipped ? backFaceId : frontFaceId}
                                style={{transformStyle: 'preserve-3d'}}
                                className="relative block h-full w-full touch-none select-none rounded-[20px] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"
                            >
                                {reduceMotion ? (
                                    <div className="relative h-full w-full">
                                        <div className={`absolute inset-0 transition-opacity duration-200 ${flipped ? 'pointer-events-none opacity-0' : 'opacity-100'}`}>
                                            {frontFace}
                                        </div>
                                        <div className={`absolute inset-0 transition-opacity duration-200 ${flipped ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
                                            {backFace}
                                        </div>
                                    </div>
                                ) : (
                                    <div
                                        className="relative h-full w-full"
                                        style={{
                                            transformStyle: 'preserve-3d',
                                            transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                                            transition: 'transform 0.58s cubic-bezier(0.22, 1, 0.36, 1)',
                                        }}
                                    >
                                        {frontFace}
                                        {backFace}
                                    </div>
                                )}
                            </button>
                        </div>
                    </div>

                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-3 left-1/2 h-3 w-[78%] -translate-x-1/2"
                    >
                        <div
                            ref={shadowRef}
                            className="h-full w-full rounded-full"
                            style={{background: 'radial-gradient(ellipse at center, rgba(15, 23, 42, 0.26) 0%, rgba(15, 23, 42, 0) 72%)', transition: 'transform 0.14s ease-out'}}
                        />
                    </div>
                </div>
            </div>
        </>
    );
}

interface PodiumListProps {
    podium: BardexPodiumEntry[];
    isLoading: boolean;
    isError: boolean;
}

/** Top 3 public du bar ; le verso reste lisible même sans capture (R6). */
function PodiumList({podium, isLoading, isError}: PodiumListProps) {
    if (isLoading) {
        return (
            <p className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-center text-[8px] font-bold text-slate-300">
                Chargement du podium…
            </p>
        );
    }
    if (isError) {
        return (
            <p className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-center text-[8px] font-bold text-slate-300">
                Podium indisponible
            </p>
        );
    }
    if (podium.length === 0) {
        return (
            <p className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-center text-[8px] font-bold text-slate-300">
                Aucun pilier pour l'instant
            </p>
        );
    }
    return (
        <>
            {podium.map((entry, index) => {
                // Visiteur hors squads communes : le backend ne fournit ni id ni
                // pseudo, on l'affiche discrètement, sans lien (S-1).
                const anonymous = entry.user_id === null;
                return (
                    <div
                        key={`${entry.user_id ?? 'anonyme'}-${index}`}
                        className={`flex items-center justify-between gap-1 rounded-md px-1.5 py-0.5 ${
                            index === 0
                                ? 'border border-amber-400/40 bg-amber-400/20'
                                : 'border border-white/10 bg-white/5'
                        }`}
                    >
                        <span className="min-w-0">
                            <span
                                className={`block text-[5.5px] font-black uppercase tracking-wider ${
                                    index === 0 ? 'text-amber-300' : 'text-slate-400'
                                }`}
                            >
                                {PODIUM_LABELS[index]}
                            </span>
                            <span
                                className={`block truncate text-[8px] font-extrabold leading-tight ${
                                    anonymous
                                        ? 'italic text-slate-400'
                                        : index === 0 ? 'text-amber-200' : 'text-slate-200'
                                }`}
                            >
                                {entry.username}
                            </span>
                        </span>
                        <span className="shrink-0 text-[8px] font-black text-white">{entry.visits}x</span>
                    </div>
                );
            })}
        </>
    );
}
