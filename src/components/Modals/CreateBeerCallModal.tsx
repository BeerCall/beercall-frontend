import {useState, useEffect, useLayoutEffect, useId, useRef, type FocusEvent} from 'react';
import type {AxiosResponse} from 'axios';
import {X, Send, Beer} from 'lucide-react';
import {motion, AnimatePresence} from 'framer-motion';
import {useQueryClient} from '@tanstack/react-query';
import {api} from '../../lib/api';
import {toast} from '../../store/useToastStore';
import type {BeerCall} from '../../types/dashboard';
import {invalidateCaptureQueries, useBeerCallJob} from '../../hooks/useBeerCallJob';
import {useBars} from '../../hooks/useBardex';
import {processBeerCallImage, ImagePreparationError} from '../../lib/processBeerCallImage';
import {useLocationStore} from '../../store/useLocationStore';
import BarCombobox from '../Bardex/BarCombobox';
import type {BarOut} from '../../types/bardex';

type SubmissionPhase = 'idle' | 'preparing' | 'uploading';

/**
 * Centre le champ qui reçoit le focus dans la zone défilante. Sur iPhone, le
 * pied fixe « Lancer l'appel » masquait sinon le champ « Nom de l'apéro ».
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

interface CreateBeerCallModalProps {
    squadId: string;
    photoFile: File | null;
    location: { lat: number; lng: number } | null;
    scheduledApero?: BeerCall | null;
    onClose: () => void;
}

export default function CreateBeerCallModal({squadId, photoFile, location, scheduledApero, onClose}: CreateBeerCallModalProps) {
    const queryClient = useQueryClient();
    const aperoNameId = useId();
    const [selectedBar, setSelectedBar] = useState<BarOut | null>(null);
    const [aperoName, setAperoName] = useState(scheduledApero?.location_name ?? '');
    const {data: bardexBars} = useBars();
    const scheduledBar = scheduledApero?.bar_id
        ? bardexBars?.find((bar) => bar.id === scheduledApero.bar_id) ?? null
        : null;
    const [submissionPhase, setSubmissionPhase] = useState<SubmissionPhase>('idle');
    const isSubmittingRef = useRef(false);
    const [preview, setPreview] = useState<{file: File; url: string} | null>(null);
    const previewUrl = preview?.file === photoFile ? preview.url : null;
    const [jobId, setJobId] = useState<string | null>(null);
    const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
    const handledJob = useRef<string | null>(null);
    const panelRef = useRef<HTMLDivElement | null>(null);
    const footerRef = useRef<HTMLDivElement | null>(null);
    const [footerSpace, setFooterSpace] = useState(0);
    const [keyboardInset, setKeyboardInset] = useState(0);
    const [viewportHeight, setViewportHeight] = useState<number | null>(null);

    const { status, rejectReason, trackingUnavailable, trackingPaused, resumeTracking } = useBeerCallJob(squadId, jobId);
    // Abonnement au fix courant : la perte de permission désactive le bouton
    // d'une modale déjà ouverte, sans attendre un nouveau clic.
    const hasLiveFix = useLocationStore(state =>
        state.hasSessionFix && state.locationStatus === 'available' && state.userLocation !== null);
    // Position live pour le tri et le badge « à portée » de la combobox.
    const liveLocation = useLocationStore(state =>
        state.hasSessionFix && state.locationStatus === 'available' ? state.userLocation : null);

    const isTerminal = status === 'succeeded' || status === 'rejected' || status === 'failed';
    // État dérivé : un job terminé n'est plus en cours de soumission, sans setState dans un effet.
    const phase: SubmissionPhase = isTerminal ? 'idle' : submissionPhase;
    const isSubmitting = phase !== 'idle' || Boolean(jobId && !isTerminal);

    const [slowNoticeJobId, setSlowNoticeJobId] = useState<string | null>(null);
    const [checkingJobId, setCheckingJobId] = useState<string | null>(null);
    const checkCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Chaque changement de job (ou passage terminal) invalide les timers du précédent :
    // un callback périmé ne peut ni afficher la notice ni relâcher un autre cooldown.
    const jobGenerationRef = useRef(0);

    // Le drapeau est indexé par job : changer de job masque la notice sans remise à zéro synchrone.
    const showSlowNotice = Boolean(jobId) && !isTerminal && slowNoticeJobId === jobId;
    const isCheckingStatus = Boolean(jobId) && !isTerminal && checkingJobId === jobId;

    useEffect(() => {
        jobGenerationRef.current += 1;
        if (checkCooldownTimerRef.current !== null) {
            window.clearTimeout(checkCooldownTimerRef.current);
            checkCooldownTimerRef.current = null;
        }

        if (!jobId || isTerminal) {
            return;
        }

        const generation = jobGenerationRef.current;
        const timer = window.setTimeout(() => {
            if (jobGenerationRef.current !== generation) return;
            setSlowNoticeJobId(jobId);
        }, 10000);

        return () => {
            window.clearTimeout(timer);
        };
    }, [jobId, isTerminal]);

    useEffect(() => {
        return () => {
            jobGenerationRef.current += 1;
            if (checkCooldownTimerRef.current !== null) {
                window.clearTimeout(checkCooldownTimerRef.current);
                checkCooldownTimerRef.current = null;
            }
        };
    }, []);

    const handleCheckStatus = () => {
        if (isCheckingStatus || !jobId || isTerminal) return;
        setCheckingJobId(jobId);
        resumeTracking();
        if (checkCooldownTimerRef.current !== null) {
            window.clearTimeout(checkCooldownTimerRef.current);
        }
        const generation = jobGenerationRef.current;
        const checkedJobId = jobId;
        checkCooldownTimerRef.current = window.setTimeout(() => {
            checkCooldownTimerRef.current = null;
            if (jobGenerationRef.current !== generation) return;
            setCheckingJobId(current => (current === checkedJobId ? null : current));
        }, 1000);
    };

    useEffect(() => {
        if (!jobId || !isTerminal || handledJob.current === jobId) return;
        handledJob.current = jobId;
        isSubmittingRef.current = false;
        if (status === 'succeeded') {
            queryClient.invalidateQueries({queryKey: ['squad', squadId]});
            onClose();
        } else if (status === 'rejected') {
            toast.error("Alerte Fraude 🚨", rejectReason || "Photo refusée !");
        } else if (status === 'failed') {
            toast.error("Erreur", "Une erreur technique est survenue.");
        }
    }, [jobId, isTerminal, status, rejectReason, onClose, squadId, queryClient]);

    useEffect(() => {
        if (photoFile) {
            const reader = new FileReader();
            reader.onload = () => {
                if (typeof reader.result === 'string') setPreview({file: photoFile, url: reader.result});
            };
            reader.readAsDataURL(photoFile);
            return () => { reader.onload = null; reader.abort(); };
        }
    }, [photoFile]);

    // Réserve sous le contenu la place exacte du pied fixe (+ safe-area via le
    // padding calculé) pour que « Nom de l'apéro » reste atteignable.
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

    const readLiveFix = () => {
        const current = useLocationStore.getState();
        return current.hasSessionFix && current.locationStatus === 'available' ? current.userLocation : null;
    };

    const handleSubmit = async () => {
        if (isSubmittingRef.current || Boolean(jobId && !isTerminal) || !photoFile || !location || !aperoName.trim()) return;
        const startFix = readLiveFix();
        if (!startFix) {
            toast.error("GPS actuel nécessaire", "Une position GPS actuelle est nécessaire pour lancer l'appel.");
            return;
        }
        isSubmittingRef.current = true;
        setSubmissionPhase('preparing');
        const requestKey = isTerminal ? crypto.randomUUID() : idempotencyKey;
        if (isTerminal) {
            setIdempotencyKey(requestKey);
            setJobId(null);
        }

        try {
            const fixedPhoto = await processBeerCallImage(photoFile);

            // La préparation photo est asynchrone : revalider le fix juste avant le POST.
            const postFix = readLiveFix();
            if (!postFix) {
                isSubmittingRef.current = false;
                setSubmissionPhase('idle');
                toast.error("GPS actuel nécessaire", "La position GPS a changé pendant la préparation. Rapproche-toi et réessaie.");
                return;
            }

            setSubmissionPhase('uploading');

            const formData = new FormData();
            formData.append('file', fixedPhoto);
            formData.append('latitude', postFix.lat.toString());
            formData.append('longitude', postFix.lng.toString());
            formData.append('location_name', aperoName.trim());
            if (!scheduledApero && selectedBar) {
                // Lieu facultatif : le bar accompagne le nom de l'apéro, le serveur vérifie la distance.
                formData.append('bar_id', selectedBar.id);
            }

            let res: AxiosResponse<{job_id?: string}>;

            if (scheduledApero) {
                res = await api.post(`/squads/${squadId}/beer-calls/${scheduledApero.id}/start/`, formData, {
                    headers: {
                        'Content-Type': 'multipart/form-data',
                        'Idempotency-Key': requestKey
                    },
                });
            } else {
                res = await api.post(`/squads/${squadId}/beer-calls/`, formData, {
                    headers: {
                        'Content-Type': 'multipart/form-data',
                        'Idempotency-Key': requestKey
                    },
                });
            }

            if (res.data?.job_id) {
                setJobId(res.data.job_id);
                setSubmissionPhase('idle');
            } else {
                isSubmittingRef.current = false;
                setSubmissionPhase('idle');
                invalidateCaptureQueries(queryClient, squadId);
                onClose();
            }
        } catch (err) {
            isSubmittingRef.current = false;
            setSubmissionPhase('idle');
            if (err instanceof ImagePreparationError) {
                toast.error("Erreur 🚨", err.message);
            } else {
                const axiosError = err as { response?: { status?: number; data?: { detail?: string } } };
                const detail = axiosError.response?.data?.detail;
                const outOfRangeWithBar = axiosError.response?.status === 400 && selectedBar !== null
                    && /approche-toi/.test(detail ?? '');
                const errorMessage = outOfRangeWithBar
                    ? `${(detail ?? "Ce bar est hors de ta zone").replace(/\s*[.!?]?\s*$/, '')} ou retire le lieu.`
                    : detail || "Erreur serveur inattendue";
                toast.error("Erreur 🚨", errorMessage);
            }
        }
    };

    const isFormValid = location !== null && aperoName.trim().length > 0 && hasLiveFix;

    const getButtonLabel = () => {
        if (jobId && !isTerminal) {
            if (status === 'running') {
                return 'VÉRIFICATION DE LA PHOTO…';
            }
            return 'PHOTO EN ATTENTE DE VÉRIFICATION…';
        }
        if (phase === 'preparing') {
            return 'PRÉPARATION DE LA PHOTO…';
        }
        if (phase === 'uploading') {
            return 'ENVOI DE LA PHOTO…';
        }
        return 'LANCER L\'APPEL';
    };

    return (
        <AnimatePresence>
            {photoFile && (
                <>
                    <motion.div
                        initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}
                        className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100]"
                    />
                    <motion.div
                        ref={panelRef}
                        initial={{y: "100%"}} animate={{y: 0}} exit={{y: "100%"}}
                        transition={{type: "spring", damping: 25, stiffness: 200}}
                        className="fixed bottom-0 left-0 right-0 bg-white rounded-t-[3rem] p-8 z-[101] shadow-2xl flex flex-col max-h-[90vh]"
                        style={{
                            bottom: keyboardInset > 0 ? `${keyboardInset}px` : undefined,
                            maxHeight: viewportHeight !== null
                                ? `min(90vh, ${Math.max(240, Math.round(viewportHeight - 12))}px)`
                                : undefined,
                        }}
                    >
                        <div className="flex justify-between items-center mb-6">
                            <h2 className="text-2xl font-black text-gray-900 uppercase italic tracking-tighter">
                                {scheduledApero ? "Démarrer l'Apéro" : "Valider l'Apéro"}
                            </h2>
                            <button onClick={onClose} className="p-2 bg-gray-100 rounded-full text-gray-400"><X
                                size={20}/></button>
                        </div>

                        <div
                            className="flex-1 overflow-y-auto space-y-6"
                            onFocus={scrollFocusedFieldIntoView}
                            style={{paddingBottom: `calc(${footerSpace}px + env(safe-area-inset-bottom))`}}
                        >
                            {/* APERÇU DE LA PHOTO */}
                            <div
                                className="relative w-full aspect-[3/4] rounded-[2rem] overflow-hidden shadow-inner bg-gray-900">
                                {previewUrl &&
                                    <img src={previewUrl} alt="Preview" className="w-full h-full object-cover"/>}
                                <div
                                    className="absolute top-4 right-4 bg-black/50 backdrop-blur px-3 py-1 rounded-full border border-white/20">
                                    <span
                                        className="text-xs font-black text-white uppercase tracking-widest">Preuve 📸</span>
                                </div>
                            </div>

                            {/* INFOS DU LIEU */}
                            {scheduledApero ? (
                                <div className="space-y-3">
                                    <label
                                        htmlFor={aperoNameId}
                                        className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 flex items-center gap-1">
                                        <Beer size={12}/> Nom de l'apéro <span className="text-red-500">*</span>
                                    </label>
                                    {scheduledBar && (
                                        <div className="flex items-start gap-3 rounded-2xl bg-gray-50 p-4">
                                            {scheduledBar.thumb_url ? (
                                                <img
                                                    src={scheduledBar.thumb_url}
                                                    alt=""
                                                    width={48}
                                                    height={36}
                                                    loading="lazy"
                                                    decoding="async"
                                                    className="h-9 w-12 shrink-0 rounded object-cover"
                                                />
                                            ) : (
                                                <span aria-hidden="true" className="shrink-0 text-2xl">
                                                    {scheduledBar.icon}
                                                </span>
                                            )}
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate font-black text-sm text-slate-800">
                                                    {scheduledBar.name}
                                                </p>
                                                <p className="mt-0.5 truncate text-xs text-gray-500">
                                                    {[scheduledBar.address, scheduledBar.district]
                                                        .filter(Boolean)
                                                        .join(' · ') || scheduledBar.city}
                                                </p>
                                                <p className="mt-1 text-[9px] font-black uppercase tracking-wider text-gray-400">
                                                    {scheduledBar.rarity_label}
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                    <input
                                        id={aperoNameId}
                                        type="text" placeholder="Ex : Afterwork du vendredi"
                                        value={scheduledApero.location_name} readOnly disabled
                                        className="w-full p-5 rounded-2xl bg-gray-50 border-4 border-transparent focus:border-beer focus:outline-none font-bold text-lg transition-all disabled:opacity-70 disabled:cursor-not-allowed"
                                    />
                                </div>
                            ) : (
                                <div className="space-y-6">
                                    <BarCombobox
                                        value={selectedBar}
                                        onChange={setSelectedBar}
                                        origin={liveLocation}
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
                                            className="w-full min-h-[44px] p-5 rounded-2xl bg-gray-50 border-4 border-transparent focus:border-beer focus:outline-none font-bold text-lg transition-all"
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        <div
                            ref={footerRef}
                            className="absolute left-8 right-8"
                            style={{bottom: 'calc(2rem + env(safe-area-inset-bottom))'}}
                        >
                            {trackingUnavailable && (
                                <div role="status" className="mb-3 text-sm text-gray-900">
                                    Suivi indisponible : votre demande est conservée, son résultat reste inconnu.
                                    {trackingPaused && <button type="button" onClick={resumeTracking}
                                        className="ml-2 underline">Reprendre le suivi</button>}
                                </div>
                            )}
                            {showSlowNotice && !isTerminal && Boolean(jobId) && (
                                <div role="status" className="mb-3 text-sm text-gray-900">
                                    La vérification prend plus de temps que prévu.
                                    <button
                                        type="button"
                                        onClick={handleCheckStatus}
                                        disabled={isCheckingStatus}
                                        className="ml-2 underline disabled:opacity-50"
                                    >
                                        Vérifier le statut
                                    </button>
                                </div>
                            )}
                            <button
                                onClick={handleSubmit}
                                disabled={isSubmitting || !isFormValid}
                                className="w-full bg-beer text-white p-6 rounded-[2.5rem] font-black text-xl shadow-xl shadow-beer/30 flex items-center justify-center gap-3 active:scale-95 transition-all disabled:opacity-50 disabled:grayscale"
                            >
                                {getButtonLabel()} <Send size={24}/>
                            </button>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );
}
