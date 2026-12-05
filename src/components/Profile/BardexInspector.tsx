import {useRef, useState} from 'react';
import type {CSSProperties, PointerEvent as ReactPointerEvent} from 'react';
import {motion, useSpring} from 'framer-motion';
import {CalendarDays, MapPin, Maximize2} from 'lucide-react';
import BardexCard from '../Bardex/BardexCard';
import BardexArtworkZoom from './BardexArtworkZoom';
import type {BarRarity, BardexCardOut} from '../../types/bardex';

interface BardexInspectorProps {
    card: BardexCardOut | null;
    isLoading: boolean;
    isError: boolean;
    isOwnProfile: boolean;
}

const RARITY_BADGE: Record<BarRarity, string> = {
    common: 'bg-slate-100 text-slate-700',
    rare: 'bg-sky-100 text-sky-800',
    epic: 'bg-violet-100 text-violet-800',
    legendary: 'bg-amber-100 text-amber-900',
};

type HoloVars = CSSProperties & {
    '--bardex-mx': string;
    '--bardex-my': string;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function formatCapturedDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    // Profil d'autrui : le backend renvoie une date seule (minuit UTC). La lire
    // en UTC évite un affichage J-1 dans les fuseaux négatifs.
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    const isMidnightUtc =
        date.getUTCHours() === 0 &&
        date.getUTCMinutes() === 0 &&
        date.getUTCSeconds() === 0 &&
        date.getUTCMilliseconds() === 0;
    return date.toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        ...(isDateOnly || isMidnightUtc ? {timeZone: 'UTC'} : {}),
    });
}

/**
 * Inspecteur de carte 3D de l'onglet Bardex (R1) : carte sélectionnée en grand,
 * inclinaison au doigt/souris avec retour au repos, reflet holographique et
 * fiche d'identité du bar. Les données masquées par l'API restent « À découvrir ».
 */
export default function BardexInspector({card, isLoading, isError, isOwnProfile}: BardexInspectorProps) {
    const [zoomOpen, setZoomOpen] = useState(false);

    if (isLoading) {
        return (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-beer border-t-transparent"/>
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                    Chargement de l'inspecteur…
                </p>
            </div>
        );
    }

    if (isError) {
        return (
            <div className="flex h-full w-full items-center justify-center px-6 text-center">
                <p className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                    Inspecteur indisponible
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

    const location = [card.district, card.city].filter((part): part is string => Boolean(part)).join(' · ');
    const canZoom = card.captured && Boolean(card.artwork_url ?? card.thumb_url);

    return (
        <>
            <section
                aria-label={`Inspecteur de la carte ${card.name}`}
                className="flex h-full w-full items-center justify-center gap-4 px-4 sm:gap-8 sm:px-8"
            >
                <BardexTiltCard key={card.id} card={card}/>

                <div className="flex min-w-0 flex-1 flex-col gap-1.5 self-center max-h-full overflow-y-auto hide-scrollbar py-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span
                            className={`rounded-md px-2 py-0.5 text-[9px] font-black uppercase tracking-wider shadow-sm ${RARITY_BADGE[card.rarity]}`}
                        >
                            {card.rarity_label}
                        </span>
                        <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[9px] font-black text-gray-700">
                            N° {card.dex_num}
                        </span>
                        <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[9px] font-black text-gray-700">
                            {card.icon} {card.type}
                        </span>
                    </div>

                    <h2 className="min-w-0 truncate text-lg font-black uppercase italic leading-none tracking-tight text-slate-900 sm:text-2xl">
                        {card.name}
                    </h2>

                    {card.captured ? (
                        <>
                            {card.concept_title && (
                                <p className="line-clamp-1 text-[11px] font-black uppercase italic tracking-wide text-amber-700">
                                    {card.concept_title}
                                </p>
                            )}
                            {card.flavor_text && (
                                <p className="line-clamp-2 text-[11px] font-medium leading-snug text-gray-600">
                                    « {card.flavor_text} »
                                </p>
                            )}
                        </>
                    ) : (
                        <span
                            className="inline-flex w-fit items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-amber-300">
                            À découvrir
                        </span>
                    )}

                    <div className="mt-0.5 space-y-1 text-[10px] font-bold text-gray-500">
                        {location && (
                            <p className="flex items-start gap-1.5">
                                <MapPin size={12} className="mt-px shrink-0 text-gray-400"/>
                                <span className="min-w-0 truncate">{location}</span>
                            </p>
                        )}
                        {card.address && (
                            <p className="truncate pl-[18px]">{card.address}</p>
                        )}
                        {card.captured && card.captured_at ? (
                            <p className="flex items-center gap-1.5">
                                <CalendarDays size={12} className="shrink-0 text-gray-400"/>
                                <span>Capturée le {formatCapturedDate(card.captured_at)}</span>
                            </p>
                        ) : !card.captured ? (
                            <p className="pl-[18px] text-gray-400">
                                Capture ce bar pour révéler son illustration et son histoire.
                            </p>
                        ) : null}
                        {card.captured && !card.active && (
                            <p className="text-[9px] font-black uppercase tracking-widest text-amber-700">
                                Bar inactif — capture conservée
                            </p>
                        )}
                    </div>

                    {canZoom && (
                        <button
                            type="button"
                            onClick={() => setZoomOpen(true)}
                            className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-full bg-violet-600 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-white shadow-sm transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                        >
                            <Maximize2 size={12}/>
                            Zoom
                        </button>
                    )}
                </div>
            </section>

            {zoomOpen && (
                <BardexArtworkZoom card={card} onClose={() => setZoomOpen(false)}/>
            )}
        </>
    );
}

interface BardexTiltCardProps {
    card: BardexCardOut;
}

/**
 * Carte 3D de l'inspecteur : perspective, inclinaison au pointeur (avec ressort
 * de retour) et reflets holographiques pilotés par la position du doigt.
 */
function BardexTiltCard({card}: BardexTiltCardProps) {
    const rotateX = useSpring(0, {stiffness: 260, damping: 24, mass: 0.5});
    const rotateY = useSpring(0, {stiffness: 260, damping: 24, mass: 0.5});
    const dragging = useRef<{pointerId: number} | null>(null);
    const [holo, setHolo] = useState({x: 50, y: 35});

    const resetTilt = () => {
        dragging.current = null;
        rotateX.set(0);
        rotateY.set(0);
        setHolo({x: 50, y: 35});
    };

    const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        dragging.current = {pointerId: event.pointerId};
    };

    const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (!dragging.current || dragging.current.pointerId !== event.pointerId) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const px = (event.clientX - rect.left) / rect.width;
        const py = (event.clientY - rect.top) / rect.height;
        rotateY.set(clamp((px - 0.5) * 26, -16, 16));
        rotateX.set(clamp((0.5 - py) * 22, -14, 14));
        setHolo({x: clamp(px * 100, 0, 100), y: clamp(py * 100, 0, 100)});
    };

    const isPremium = card.rarity === 'epic' || card.rarity === 'legendary';
    const holoStyle: HoloVars = {
        '--bardex-mx': `${holo.x}%`,
        '--bardex-my': `${holo.y}%`,
    };

    return (
        <div className="relative shrink-0" style={{height: 'clamp(112px, calc(50vh - 180px - env(safe-area-inset-top, 0px)), 250px)', aspectRatio: '2 / 3'}}>
            <motion.div
                initial={{opacity: 0, scale: 0.9, rotateY: -14}}
                animate={{opacity: 1, scale: 1, rotateY: 0}}
                transition={{duration: 0.32, ease: [0.22, 1, 0.36, 1]}}
                className="h-full w-full"
            >
                <motion.div
                    style={{rotateX, rotateY, transformPerspective: 900}}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={resetTilt}
                    onPointerCancel={resetTilt}
                    onLostPointerCapture={resetTilt}
                    className="relative h-full w-full touch-none select-none"
                >
                    <BardexCard bar={card} captured={card.captured} size="hero"/>
                    <div className="bardex-holo z-20 rounded-2xl" style={holoStyle}/>
                    {isPremium && (
                        <div className="bardex-holo-prism z-20 rounded-2xl" style={holoStyle}/>
                    )}
                </motion.div>
            </motion.div>
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-2 left-1/2 h-2.5 w-[78%] -translate-x-1/2 rounded-full"
                style={{background: 'radial-gradient(ellipse at center, rgba(15, 23, 42, 0.28) 0%, rgba(15, 23, 42, 0) 72%)'}}
            />
        </div>
    );
}
