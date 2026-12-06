import {useCallback, useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {motion} from 'framer-motion';
import BardexCard from './BardexCard';
import {useBardexTransitionStore, type BardexFlight} from '../../store/useBardexTransitionStore';
import {useScreenEdgeColors} from '../../lib/screenEdgeColors';
import type {BarRarity} from '../../types/bardex';

/** Durée du vol, alignée sur la vitrine (transition douce, léger rebond). */
const FLY_MS = 900;
/** Repli : si l'inspecteur ne publie pas sa cible, on fond sur place. */
const TARGET_TIMEOUT_MS = 3000;

const RARITY_FRAME: Record<BarRarity, string> = {
    common: 'bg-gradient-to-br from-slate-300 via-slate-400 to-slate-500',
    rare: 'bg-gradient-to-br from-cyan-400 via-sky-500 to-blue-600',
    epic: 'bg-gradient-to-br from-purple-400 via-fuchsia-500 to-indigo-600',
    legendary: 'bg-gradient-to-br from-amber-300 via-yellow-400 to-orange-500',
};

/**
 * Couche volante de la transition « carte révélée → inspecteur du Bardex ».
 * Montée sous `BardexRevealHost` (donc dans `Layout`), elle survit à la
 * navigation : la carte révélée est copiée ici avant de rejoindre le rectangle
 * publié par l'inspecteur, puis fondue dans la scène. Repli en fondu si la cible
 * n'arrive pas. En `prefers-reduced-motion`, l'hôte ne démarre jamais le vol.
 */
export default function BardexFlightLayer() {
    const flight = useBardexTransitionStore((state) => state.flight);
    // Le vol prolonge le bleu nuit de l'overlay jusqu'à son atterrissage.
    useScreenEdgeColors({top: '#0B1120', bottom: '#0B1120'}, flight !== null);
    if (!flight) return null;
    return createPortal(<FlightCard key={flight.bar.id} flight={flight}/>, document.body);
}

function FlightCard({flight}: {flight: BardexFlight}) {
    const targetBarId = useBardexTransitionStore((state) => state.targetBarId);
    const targetRect = useBardexTransitionStore((state) => state.targetRect);
    const finish = useBardexTransitionStore((state) => state.finish);
    const [timedOut, setTimedOut] = useState(false);

    const {bar, from} = flight;
    const hasTarget = targetBarId === bar.id && targetRect !== null;
    const canFly = hasTarget && !timedOut;

    const handleDone = useCallback(() => finish(bar.id), [finish, bar.id]);

    // Repli : cible toujours absente au bout du délai → fondu sur place.
    useEffect(() => {
        if (hasTarget) return;
        const timer = window.setTimeout(() => setTimedOut(true), TARGET_TIMEOUT_MS);
        return () => window.clearTimeout(timer);
    }, [hasTarget]);

    // Fin du vol (ou du fondu de repli) : on rend la main et on allume le halo.
    // Une cible republiée (ResizeObserver) change `targetRect` : la minuterie de
    // fin est alors relancée avec la trajectoire, pour ne jamais couper le vol.
    useEffect(() => {
        if (!canFly && !timedOut) return;
        const timer = window.setTimeout(handleDone, canFly ? FLY_MS : 240);
        return () => window.clearTimeout(timer);
    }, [canFly, timedOut, handleDone, targetRect]);

    const dx = hasTarget && targetRect ? targetRect.left - from.left : 0;
    const dy = hasTarget && targetRect ? targetRect.top - from.top : 0;
    const scale = hasTarget && targetRect && from.width > 0 ? targetRect.width / from.width : 1;

    return (
        <motion.div
            aria-hidden="true"
            className="pointer-events-none fixed z-[300]"
            style={{left: from.left, top: from.top, width: from.width, height: from.height}}
            initial={{opacity: 1}}
            animate={{opacity: timedOut && !canFly ? 0 : 1}}
            transition={{duration: 0.24, ease: 'easeOut'}}
        >
            <motion.div
                className="relative h-full w-full"
                style={{transformOrigin: 'top left'}}
                initial={false}
                animate={
                    canFly
                        ? {
                            x: [0, dx * 0.5, dx, dx],
                            y: [0, dy * 0.5 - 90, dy + 10, dy],
                            scale: [1, 1.1, scale * 0.97, scale],
                            rotate: [0, -8, 4, 0],
                            opacity: [1, 1, 1, 0],
                        }
                        : {x: 0, y: 0, scale: 1, rotate: 0, opacity: 1}
                }
                transition={
                    canFly
                        ? {duration: FLY_MS / 1000, times: [0, 0.5, 0.86, 1], ease: [0.22, 0.8, 0.3, 1]}
                        : {duration: 0}
                }
            >
                {/* Traînée/éclat : halo chaud qui accompagne la carte. */}
                <motion.div
                    className="pointer-events-none absolute -inset-6 rounded-[34px]"
                    style={{
                        background:
                            'radial-gradient(circle, rgba(251,191,36,0.6) 0%, rgba(251,143,0,0.28) 45%, rgba(251,191,36,0) 72%)',
                        filter: 'blur(10px)',
                    }}
                    initial={{opacity: 0}}
                    animate={canFly ? {opacity: [0.2, 0.6, 0], scale: [0.9, 1.2, 1.45]} : {opacity: 0}}
                    transition={{duration: FLY_MS / 1000, times: [0, 0.5, 1], ease: 'easeOut'}}
                />

                <div
                    className={`relative h-full w-full rounded-[22px] p-[5px] shadow-[0_24px_60px_rgba(0,0,0,0.65)] ${
                        RARITY_FRAME[bar.rarity]
                    }`}
                >
                    <div className="relative h-full w-full overflow-hidden rounded-[18px]">
                        <BardexCard bar={bar} captured size="full"/>
                    </div>
                </div>
            </motion.div>
        </motion.div>
    );
}
