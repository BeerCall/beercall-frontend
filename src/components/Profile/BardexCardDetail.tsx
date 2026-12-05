import {useEffect, useRef} from 'react';
import {createPortal} from 'react-dom';
import {motion} from 'framer-motion';
import {CalendarDays, MapPin, X} from 'lucide-react';
import BardexCard from '../Bardex/BardexCard';
import type {BarRarity, BardexCardOut} from '../../types/bardex';

interface BardexCardDetailProps {
    card: BardexCardOut;
    onClose: () => void;
}

const RARITY_BADGE: Record<BarRarity, string> = {
    common: 'bg-slate-100 text-slate-700',
    rare: 'bg-sky-100 text-sky-800',
    epic: 'bg-violet-100 text-violet-800',
    legendary: 'bg-amber-100 text-amber-900',
};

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

const FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Feuille de détail d'une carte capturée, en lecture seule : role dialog,
 * fermeture par Échap ou tap sur le fond, focus piégé et restauré à la fermeture.
 */
export default function BardexCardDetail({card, onClose}: BardexCardDetailProps) {
    const panelRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);
    const openerRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        openerRef.current = document.activeElement as HTMLElement | null;
        const timer = window.setTimeout(() => closeRef.current?.focus(), 30);

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                onClose();
                return;
            }
            if (event.key !== 'Tab') return;
            const panel = panelRef.current;
            if (!panel) return;
            const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
                .filter((element) => element.getClientRects().length > 0);
            if (focusables.length === 0) {
                event.preventDefault();
                panel.focus();
                return;
            }
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const active = document.activeElement as HTMLElement | null;
            const activeIndex = active ? focusables.indexOf(active) : -1;
            if (activeIndex === -1) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
                return;
            }
            if (event.shiftKey && activeIndex === 0) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && activeIndex === focusables.length - 1) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', onKeyDown);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('keydown', onKeyDown);
            const opener = openerRef.current;
            openerRef.current = null;
            if (opener?.isConnected) opener.focus();
        };
    }, [onClose]);

    const location = [card.address, card.district].filter((part): part is string => Boolean(part));

    return createPortal(
        <div className="fixed inset-0 z-[140] flex items-end justify-center sm:items-center">
            <motion.div
                initial={{opacity: 0}}
                animate={{opacity: 1}}
                className="absolute inset-0 bg-black/75 backdrop-blur-sm"
                onClick={onClose}
            />
            <motion.div
                ref={panelRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby="bardex-detail-title"
                initial={{y: '100%', opacity: 0}}
                animate={{y: 0, opacity: 1}}
                transition={{type: 'spring', damping: 26, stiffness: 220}}
                className="relative z-[141] flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[2.5rem] bg-white shadow-2xl sm:max-w-md sm:rounded-[2.5rem]"
            >
                <div className="flex shrink-0 items-start justify-between gap-3 px-6 pb-3 pt-5">
                    <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                            N° {card.dex_num}
                        </span>
                        <h2
                            id="bardex-detail-title"
                            className="truncate text-xl font-black uppercase italic leading-none tracking-tight text-slate-900"
                        >
                            {card.name}
                        </h2>
                        <span
                            className={`mt-2 inline-block rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider shadow-sm ${RARITY_BADGE[card.rarity]}`}
                        >
                            {card.rarity_label}
                        </span>
                    </div>
                    <button
                        ref={closeRef}
                        type="button"
                        onClick={onClose}
                        aria-label="Fermer"
                        className="shrink-0 rounded-full bg-gray-100 p-2 text-gray-500 transition-colors hover:bg-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-beer"
                    >
                        <X size={18}/>
                    </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-2 hide-scrollbar">
                    <div className="mx-auto w-full max-w-[260px]">
                        <BardexCard bar={card} captured size="full"/>
                    </div>

                    <div className="mt-5 space-y-4">
                        {card.concept_title && (
                            <h3 className="text-base font-black uppercase italic tracking-tight text-slate-900">
                                {card.concept_title}
                            </h3>
                        )}
                        {card.flavor_text && (
                            <p className="text-sm font-medium leading-relaxed text-gray-600">
                                {card.flavor_text}
                            </p>
                        )}

                        <div className="space-y-2.5 rounded-2xl border border-gray-100 bg-gray-50 p-4">
                            {location.length > 0 && (
                                <p className="flex items-start gap-2 text-xs font-bold text-gray-600">
                                    <MapPin size={14} className="mt-0.5 shrink-0 text-gray-400"/>
                                    <span>{location.join(' · ')}</span>
                                </p>
                            )}
                            {card.captured_at && (
                                <p className="flex items-center gap-2 text-xs font-bold text-gray-600">
                                    <CalendarDays size={14} className="shrink-0 text-gray-400"/>
                                    <span>Capturée le {formatCapturedDate(card.captured_at)}</span>
                                </p>
                            )}
                            {!card.active && (
                                <p className="text-[10px] font-black uppercase tracking-widest text-amber-700">
                                    Bar inactif — capture conservée
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            </motion.div>
        </div>,
        document.body,
    );
}
