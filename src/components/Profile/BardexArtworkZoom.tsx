import {useRef} from 'react';
import {createPortal} from 'react-dom';
import {motion, useReducedMotion} from 'framer-motion';
import {X} from 'lucide-react';
import type {BarRarity, BardexCardOut} from '../../types/bardex';
import {useFocusTrap} from '../../hooks/useFocusTrap';

interface BardexArtworkZoomProps {
    card: BardexCardOut;
    onClose: () => void;
}

const RARITY_BADGE: Record<BarRarity, string> = {
    common: 'bg-slate-100 text-slate-700',
    rare: 'bg-sky-100 text-sky-800',
    epic: 'bg-violet-100 text-violet-800',
    legendary: 'bg-amber-100 text-amber-900',
};

/**
 * Zoom plein écran de l'illustration d'une carte capturée (R1).
 * Dialogue accessible : Échap, tap sur le fond, focus piégé puis restauré.
 */
export default function BardexArtworkZoom({card, onClose}: BardexArtworkZoomProps) {
    const panelRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);
    const reduceMotion = useReducedMotion() ?? false;
    const illustration = card.artwork_url ?? card.thumb_url;

    useFocusTrap(panelRef, {onEscape: onClose, initialFocusRef: closeRef, initialFocusDelay: 30});

    if (!illustration) return null;

    return createPortal(
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <motion.div
                initial={{opacity: 0}}
                animate={{opacity: 1}}
                className="absolute inset-0 bg-slate-950/95 backdrop-blur-sm"
                onClick={onClose}
            />
            <motion.div
                ref={panelRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby="bardex-zoom-title"
                initial={reduceMotion ? {opacity: 0} : {opacity: 0, scale: 0.94}}
                animate={{opacity: 1, scale: 1}}
                transition={{duration: reduceMotion ? 0 : 0.22, ease: 'easeOut'}}
                className="relative z-[151] flex max-h-full w-full max-w-2xl flex-col items-center gap-3 outline-none"
            >
                <div className="flex w-full items-start justify-between gap-3 text-white">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${RARITY_BADGE[card.rarity]}`}
                            >
                                {card.rarity_label}
                            </span>
                            <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-black text-white/90">
                                N° {card.dex_num}
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-widest text-white/60">
                                {card.district ?? card.city}
                            </span>
                        </div>
                        <h2
                            id="bardex-zoom-title"
                            className="mt-2 truncate text-lg font-black uppercase italic leading-none tracking-tight sm:text-2xl"
                        >
                            {card.name}
                        </h2>
                    </div>
                    <button
                        ref={closeRef}
                        type="button"
                        onClick={onClose}
                        aria-label="Fermer le zoom"
                        className="shrink-0 rounded-full bg-white/15 p-2.5 text-white transition-colors hover:bg-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                        <X size={20}/>
                    </button>
                </div>

                <img
                    src={illustration}
                    alt={`Illustration de la carte ${card.name}`}
                    className="max-h-[70dvh] w-auto max-w-full rounded-2xl object-contain shadow-2xl ring-1 ring-white/20"
                />

                {card.concept_title && (
                    <p className="text-center text-sm font-black uppercase italic tracking-wide text-amber-300">
                        {card.concept_title}
                    </p>
                )}
                {card.flavor_text && (
                    <p className="max-w-xl text-center text-xs font-medium leading-relaxed text-white/70 sm:text-sm">
                        « {card.flavor_text} »
                    </p>
                )}
            </motion.div>
        </div>,
        document.body,
    );
}
