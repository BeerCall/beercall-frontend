import {useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent} from 'react';
import {motion, AnimatePresence} from 'framer-motion';
import {X, Clock, CalendarClock, Info, Beer} from 'lucide-react';
import {isAxiosError} from 'axios';
import {useScheduledAperoMutations, type ScheduleAperoPayload} from '../../hooks/useScheduledAperoMutations';
import BarCombobox from '../Bardex/BarCombobox';
import type {BarOut} from '../../types/bardex';

import {toast} from '../../store/useToastStore';

/**
 * Centre le champ qui reçoit le focus dans la zone défilante. Sur iPhone, le
 * pied fixe « Programmer » masquait sinon le champ « Nom de l'apéro ».
 * La combobox gère elle-même le défilement de sa liste.
 */
function scrollFocusedFieldIntoView(event: FocusEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.getAttribute('role') === 'combobox') return;
    requestAnimationFrame(() => {
        target.scrollIntoView({block: 'center', inline: 'nearest'});
    });
}

export default function ScheduleAperoModal({isOpen, onClose, squadId, coordinates}: {isOpen: boolean; onClose: () => void; squadId: string; coordinates: {lat: number; lng: number} | null}) {
    const aperoNameId = useId();
    const [selectedBar, setSelectedBar] = useState<BarOut | null>(null);
    const [aperoName, setAperoName] = useState('');
    const [scheduledFor, setScheduledFor] = useState('');
    const {scheduleApero} = useScheduledAperoMutations(squadId);
    const panelRef = useRef<HTMLDivElement | null>(null);
    const footerRef = useRef<HTMLDivElement | null>(null);
    const [footerSpace, setFooterSpace] = useState(0);
    const [keyboardInset, setKeyboardInset] = useState(0);
    const [viewportHeight, setViewportHeight] = useState<number | null>(null);

    // Réserve sous le contenu la place exacte du pied fixe (+ safe-area via le
    // padding calculé) pour que les derniers champs restent atteignables.
    useLayoutEffect(() => {
        const footer = footerRef.current;
        if (!footer) return;
        const update = () => setFooterSpace(footer.offsetHeight);
        update();
        const observer = new ResizeObserver(update);
        observer.observe(footer);
        return () => observer.disconnect();
    }, []);

    // Clavier iOS : remonte la feuille au-dessus du clavier (visualViewport)
    // et recentre le champ actif quand la zone visible change.
    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;
        const syncMetrics = () => {
            setViewportHeight(viewport.height);
            setKeyboardInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
        };
        const handleResize = () => {
            syncMetrics();
            const active = document.activeElement;
            if (
                active instanceof HTMLElement &&
                active.getAttribute('role') !== 'combobox' &&
                panelRef.current?.contains(active)
            ) {
                requestAnimationFrame(() => {
                    active.scrollIntoView({block: 'center', inline: 'nearest'});
                });
            }
        };
        syncMetrics();
        viewport.addEventListener('resize', handleResize);
        viewport.addEventListener('scroll', syncMetrics);
        return () => {
            viewport.removeEventListener('resize', handleResize);
            viewport.removeEventListener('scroll', syncMetrics);
        };
    }, []);

    const submit = () => {
        const date = new Date(scheduledFor);
        const name = aperoName.trim();
        if (!name || !coordinates) return;
        if (Number.isNaN(date.getTime()) || date <= new Date()) return;
        const scheduledForIso = date.toISOString();
        const payload: ScheduleAperoPayload = selectedBar
            ? {location_name: name, bar_id: selectedBar.id, scheduled_for: scheduledForIso}
            : {location_name: name, latitude: coordinates.lat, longitude: coordinates.lng, scheduled_for: scheduledForIso};
        scheduleApero.mutate(
            payload,
            {
                onSuccess: onClose,
                onError: (err: unknown) => {
                    const errorMessage = isAxiosError<{detail?: string}>(err)
                        ? err.response?.data?.detail
                        : undefined;
                    toast.error("Impossible de programmer 🚫", errorMessage || "Erreur lors de la programmation.");
                }
            }
        );
    };

    const dateObj = new Date(scheduledFor);
    const isFormValid = aperoName.trim().length > 0 && scheduledFor !== '' && !Number.isNaN(dateObj.getTime()) && dateObj > new Date();

    return (
        <AnimatePresence>
            {isOpen && coordinates && (
                <>
                    <motion.div
                        initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}
                        className="fixed inset-0 bg-black/80 backdrop-blur-md z-[120]"
                        onClick={onClose}
                    />
                    <motion.div
                        ref={panelRef}
                        initial={{y: "100%"}} animate={{y: 0}} exit={{y: "100%"}}
                        transition={{type: "spring", damping: 25, stiffness: 200}}
                        className="fixed bottom-0 left-0 right-0 bg-white rounded-t-[3rem] p-8 z-[121] shadow-2xl flex flex-col max-h-[90vh]"
                        style={{
                            bottom: keyboardInset > 0 ? `${keyboardInset}px` : undefined,
                            maxHeight: viewportHeight !== null
                                ? `min(90vh, ${Math.max(240, Math.round(viewportHeight - 12))}px)`
                                : undefined,
                        }}
                    >
                        <div className="flex justify-between items-center mb-6">
                            <h2 className="text-2xl font-black text-gray-900 uppercase italic tracking-tighter">
                                Programmer l'Apéro
                            </h2>
                            <button onClick={onClose} className="p-2 bg-gray-100 rounded-full text-gray-400 hover:bg-gray-200 transition-colors">
                                <X size={20}/>
                            </button>
                        </div>

                        <div
                            className="flex-1 overflow-y-auto space-y-6"
                            onFocus={scrollFocusedFieldIntoView}
                            style={{paddingBottom: `calc(${footerSpace}px + env(safe-area-inset-bottom))`}}
                        >
                            {/* INFOS DU LIEU */}
                            <div className="space-y-6">
                                <BarCombobox
                                    value={selectedBar}
                                    onChange={setSelectedBar}
                                    origin={coordinates}
                                    label="Lieu (facultatif)"
                                    warnOutOfRange
                                />

                                <div className="space-y-2">
                                    <label
                                        htmlFor={aperoNameId}
                                        className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 flex items-center gap-1">
                                        <Beer size={12}/> Nom de l'apéro <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        id={aperoNameId}
                                        type="text"
                                        required
                                        maxLength={80}
                                        placeholder="Ex : Afterwork du vendredi"
                                        value={aperoName}
                                        onChange={(event) => setAperoName(event.target.value)}
                                        className="w-full p-5 rounded-2xl bg-gray-50 border-4 border-transparent focus:border-beer focus:outline-none font-bold text-lg transition-all"
                                    />
                                </div>
                            </div>

                            {/* DATE ET HEURE */}
                            <div className="space-y-3">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 flex items-center gap-1">
                                    <Clock size={12}/> Date & Heure <span className="text-red-500">*</span>
                                </label>
                                <input 
                                    required 
                                    type="datetime-local" 
                                    value={scheduledFor} 
                                    onChange={e => setScheduledFor(e.target.value)} 
                                    className="w-full p-5 rounded-2xl bg-gray-50 border-4 border-transparent focus:border-beer focus:outline-none font-bold text-lg transition-all" 
                                />
                            </div>

                            {/* TEXTE INFORMATIF */}
                            <div className="bg-gray-50 p-4 rounded-2xl border-2 border-gray-100 flex items-start gap-3">
                                <div className="mt-0.5 text-beer">
                                    <Info size={18} />
                                </div>
                                <p className="text-xs text-gray-500 font-bold leading-tight">
                                    Le premier membre présent devra prendre une photo pour valider et démarrer officiellement l'apéro le jour J.
                                </p>
                            </div>
                        </div>

                        <div
                            ref={footerRef}
                            className="absolute left-8 right-8"
                            style={{bottom: 'calc(2rem + env(safe-area-inset-bottom))'}}
                        >
                            <button 
                                onClick={submit}
                                disabled={scheduleApero.isPending || !isFormValid}
                                className="w-full bg-beer text-white p-6 rounded-[2.5rem] font-black text-xl shadow-xl shadow-beer/30 flex items-center justify-center gap-3 active:scale-95 transition-all disabled:opacity-50 disabled:grayscale"
                            >
                                {scheduleApero.isPending ? 'PROGRAMMATION...' : 'PROGRAMMER'} <CalendarClock size={24}/>
                            </button>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );
}
