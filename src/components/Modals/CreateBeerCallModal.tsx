import {useState, useEffect, useId, useRef} from 'react';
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
import {useScreenEdgeColors} from '../../lib/screenEdgeColors';
import type {BarOut} from '../../types/bardex';

type SubmissionPhase = 'idle' | 'preparing' | 'uploading';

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
    const [keyboardInset, setKeyboardInset] = useState(0);
    const [viewportHeight, setViewportHeight] = useState<number | null>(null);
    const sheetRef = useRef<HTMLDivElement>(null);
    const [sheetTop, setSheetTop] = useState(0);

    // La feuille blanche descend jusqu'en bas : bande basse blanche. Le haut
    // est un voile sombre déjà flouté par le backdrop : pas de bande opaque.
    useScreenEdgeColors({top: 'transparent', bottom: '#ffffff'}, photoFile !== null);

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

    // Clavier iOS : la feuille se réduit (visualViewport) au-dessus du clavier.
    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;
        const syncMetrics = () => {
            setViewportHeight(viewport.height);
            setSheetTop(Math.max(0, Math.round(sheetRef.current?.getBoundingClientRect().top ?? 0)));
            setKeyboardInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
        };
        syncMetrics();
        viewport.addEventListener('resize', syncMetrics);
        viewport.addEventListener('scroll', syncMetrics);
        return () => {
            viewport.removeEventListener('resize', syncMetrics);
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
                        ref={sheetRef}
                        initial={{y: "100%"}} animate={{y: 0}} exit={{y: "100%"}}
                        transition={{type: "spring", damping: 25, stiffness: 200}}
                        role="dialog"
                        aria-modal="true"
                        aria-label={scheduledApero ? "Démarrer l'Apéro" : "Valider l'Apéro"}
                        className="fixed inset-x-0 z-[101] flex flex-col overflow-hidden rounded-t-[3rem] bg-white px-8 shadow-2xl"
                        style={{
                            // Mo2 — la feuille ne monte plus sous la barre d'état ;
                            // elle s'arrête au bas du viewport, la bande basse
                            // (WebKit 313800) étant peinte en blanc par la couleur
                            // de fond déclarée.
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
                        <div className="mb-3 flex shrink-0 justify-between items-center">
                            <h2 className="text-2xl font-black text-gray-900 uppercase italic tracking-tighter">
                                {scheduledApero ? "Démarrer l'Apéro" : "Valider l'Apéro"}
                            </h2>
                            <button onClick={onClose} className="p-2 bg-gray-100 rounded-full text-gray-400" aria-label="Fermer"><X
                                size={20}/></button>
                        </div>

                        {/* Aucun défilement : la photo se réduit, les champs et le
                            bouton restent visibles sur un seul écran. */}
                        <div className="flex min-h-0 flex-1 flex-col justify-between gap-3">
                            {/* APERÇU DE LA PHOTO — masqué clavier ouvert (Mo3) :
                                l'espace libéré garde les champs et le bouton
                                visibles sur un petit écran. */}
                            {keyboardInset === 0 && (
                                <div
                                    className="relative min-h-0 w-full flex-1 max-h-[52dvh] overflow-hidden rounded-[2rem] shadow-inner bg-gray-900">
                                    {previewUrl &&
                                        <img src={previewUrl} alt="Preview" className="w-full h-full object-cover"/>}
                                    <div
                                        className="absolute top-4 right-4 bg-black/50 backdrop-blur px-3 py-1 rounded-full border border-white/20">
                                        <span
                                            className="text-xs font-black text-white uppercase tracking-widest">Preuve 📸</span>
                                    </div>
                                </div>
                            )}

                            {/* INFOS DU LIEU */}
                            {scheduledApero ? (
                                <div className="shrink-0 space-y-2">
                                    <label
                                        htmlFor={aperoNameId}
                                        className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 flex items-center gap-1">
                                        <Beer size={12}/> Nom de l'apéro <span className="text-red-500">*</span>
                                    </label>
                                    {scheduledBar && (
                                        <div className="flex items-start gap-3 rounded-2xl bg-gray-50 p-3">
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
                                        className="w-full min-h-[44px] p-4 rounded-2xl bg-gray-50 border-4 border-transparent font-bold text-lg disabled:opacity-70 disabled:cursor-not-allowed"
                                    />
                                </div>
                            ) : (
                                <div className="shrink-0 space-y-3">
                                    <BarCombobox
                                        value={selectedBar}
                                        onChange={setSelectedBar}
                                        origin={liveLocation}
                                        label="Lieu (facultatif)"
                                        warnOutOfRange
                                        listPlacement="up"
                                    />
                                    <div className="space-y-1">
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
                                            className="w-full min-h-[44px] p-4 rounded-2xl bg-gray-50 border-4 border-transparent focus:border-beer focus:outline-none font-bold text-lg transition-all"
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Pied collé en bas, au-dessus de la safe-area. */}
                        <div className={`shrink-0 ${keyboardInset > 0 ? 'pt-2' : 'pt-3'}`}>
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
                                className={`w-full bg-beer text-white font-black shadow-xl shadow-beer/30 flex items-center justify-center active:scale-95 transition-all disabled:opacity-50 disabled:grayscale ${
                                    keyboardInset > 0
                                        ? 'gap-2 rounded-[1.75rem] p-3 text-base'
                                        : 'gap-3 rounded-[2.5rem] p-6 text-xl'
                                }`}
                            >
                                {getButtonLabel()} <Send size={keyboardInset > 0 ? 18 : 24}/>
                            </button>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );
}
