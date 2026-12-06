import {useEffect, useId, useRef, useState, type FocusEvent} from 'react';
import {motion, AnimatePresence} from 'framer-motion';
import {X, Clock, CalendarClock, Info, Beer} from 'lucide-react';
import {isAxiosError} from 'axios';
import {useScheduledAperoMutations, type ScheduleAperoPayload} from '../../hooks/useScheduledAperoMutations';
import BarCombobox from '../Bardex/BarCombobox';
import {useScreenEdgeColors} from '../../lib/screenEdgeColors';
import type {BarOut} from '../../types/bardex';

import {toast} from '../../store/useToastStore';

/**
 * Amène le champ qui reçoit le focus dans la zone défilante (le pied est dans
 * le flux, plus rien ne le recouvre). La combobox est calée en haut de la zone
 * pour laisser sa liste visible dessous ; les autres champs sont centrés.
 */
function scrollFocusedFieldIntoView(event: FocusEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const block = target.getAttribute('role') === 'combobox' ? 'start' : 'center';
    requestAnimationFrame(() => {
        target.scrollIntoView({block, inline: 'nearest'});
    });
}

export default function ScheduleAperoModal({isOpen, onClose, squadId, coordinates}: {isOpen: boolean; onClose: () => void; squadId: string; coordinates: {lat: number; lng: number} | null}) {
    const aperoNameId = useId();
    const [selectedBar, setSelectedBar] = useState<BarOut | null>(null);
    const [aperoName, setAperoName] = useState('');
    const [scheduledFor, setScheduledFor] = useState('');
    const {scheduleApero} = useScheduledAperoMutations(squadId);
    // La feuille blanche descend jusqu'en bas : bande basse blanche. Le haut
    // est un voile sombre déjà flouté par le backdrop : pas de bande opaque.
    useScreenEdgeColors({top: 'transparent', bottom: '#ffffff'}, isOpen);
    const panelRef = useRef<HTMLDivElement | null>(null);
    const [keyboardInset, setKeyboardInset] = useState(0);
    const [viewportHeight, setViewportHeight] = useState<number | null>(null);
    const [sheetTop, setSheetTop] = useState(0);

    // Clavier iOS : remonte la feuille au-dessus du clavier (visualViewport)
    // et recentre le champ actif quand la zone visible change.
    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;
        const syncMetrics = () => {
            setViewportHeight(viewport.height);
            setSheetTop(Math.max(0, Math.round(panelRef.current?.getBoundingClientRect().top ?? 0)));
            setKeyboardInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
        };
        const handleResize = () => {
            syncMetrics();
            const active = document.activeElement;
            if (active instanceof HTMLElement && panelRef.current?.contains(active)) {
                const block = active.getAttribute('role') === 'combobox' ? 'start' : 'center';
                requestAnimationFrame(() => {
                    active.scrollIntoView({block, inline: 'nearest'});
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
        if (!name) return;
        if (Number.isNaN(date.getTime()) || date <= new Date()) return;
        const scheduledForIso = date.toISOString();
        let payload: ScheduleAperoPayload;
        if (selectedBar) {
            // Un bar choisi porte les coordonnées : un point carte peut manquer.
            payload = {location_name: name, bar_id: selectedBar.id, scheduled_for: scheduledForIso};
        } else {
            if (!coordinates) return;
            payload = {
                location_name: name,
                latitude: coordinates.lat,
                longitude: coordinates.lng,
                scheduled_for: scheduledForIso,
            };
        }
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
    // Sans point carte, un bar sélectionné suffit à programmer (F11-4).
    const hasOrigin = coordinates !== null || selectedBar !== null;
    const isFormValid = hasOrigin && aperoName.trim().length > 0 && scheduledFor !== ''
        && !Number.isNaN(dateObj.getTime()) && dateObj > new Date();

    return (
        <AnimatePresence>
            {isOpen && (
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
                        role="dialog"
                        aria-modal="true"
                        aria-label="Programmer l'Apéro"
                        className="fixed inset-x-0 z-[121] flex flex-col overflow-hidden rounded-t-[3rem] bg-white px-8 shadow-2xl"
                        style={{
                            // Mo2 — la feuille ne monte plus sous la barre d'état ;
                            // R9 — feuille plein écran, la zone centrale ne défile
                            // que si le clavier réduit fortement la hauteur.
                            top: 'calc(env(safe-area-inset-top) + 8px)',
                            height: keyboardInset > 0 && viewportHeight !== null
                                ? `${Math.max(240, Math.round(viewportHeight - sheetTop))}px`
                                : 'calc(100dvh - env(safe-area-inset-top) - 8px)',
                            paddingTop: keyboardInset > 0 ? '0.75rem' : '1.5rem',
                            // Clavier ouvert : la safe-area est déjà au-dessus du
                            // clavier, on ne la compte pas deux fois (F11-3).
                            paddingBottom: keyboardInset > 0 ? '0.75rem' : 'calc(1.5rem + env(safe-area-inset-bottom))',
                        }}
                    >
                        <div className="mb-3 flex justify-between items-center">
                            <h2 className="text-2xl font-black text-gray-900 uppercase italic tracking-tighter">
                                Programmer l'Apéro
                            </h2>
                            <button onClick={onClose} className="p-2 bg-gray-100 rounded-full text-gray-400 hover:bg-gray-200 transition-colors" aria-label="Fermer">
                                <X size={20}/>
                            </button>
                        </div>

                        <div
                            className="min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-4 pr-1"
                            onFocus={scrollFocusedFieldIntoView}
                        >
                            {/* INFOS DU LIEU */}
                            <div className="space-y-4">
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

                            {/* TEXTE INFORMATIF — masqué clavier ouvert (Mo3)
                                pour laisser la place aux champs et au bouton. */}
                            {keyboardInset === 0 && (
                                <div className="bg-gray-50 p-4 rounded-2xl border-2 border-gray-100 flex items-start gap-3">
                                    <div className="mt-0.5 text-beer">
                                        <Info size={18} />
                                    </div>
                                    <p className="text-xs text-gray-500 font-bold leading-tight">
                                        Le premier membre présent devra prendre une photo pour valider et démarrer officiellement l'apéro le jour J.
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* Pied collé en bas, au-dessus de la safe-area. */}
                        <div className={`shrink-0 ${keyboardInset > 0 ? 'pt-2' : 'pt-3'}`}>
                            <button 
                                onClick={submit}
                                disabled={scheduleApero.isPending || !isFormValid}
                                className={`w-full bg-beer text-white font-black shadow-xl shadow-beer/30 flex items-center justify-center active:scale-95 transition-all disabled:opacity-50 disabled:grayscale ${
                                    keyboardInset > 0
                                        ? 'gap-2 rounded-[1.75rem] p-3 text-base'
                                        : 'gap-3 rounded-[2.5rem] p-6 text-xl'
                                }`}
                            >
                                {scheduleApero.isPending ? 'PROGRAMMATION...' : 'PROGRAMMER'} <CalendarClock size={keyboardInset > 0 ? 18 : 24}/>
                            </button>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );
}
