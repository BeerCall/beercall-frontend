import {useCallback, useEffect, useMemo, useState, type ReactNode} from 'react';
import {Navigate, useLocation, useNavigate, useParams} from 'react-router-dom';
import {ArrowLeft, Loader2, RefreshCw} from 'lucide-react';
import StoryViewer, {type StoryDefinition} from '../components/Recap/StoryViewer';
import {
    buildRecapStories,
    buildSquadRecapStories,
} from '../components/Recap/stories/recapStories';
import {usePersonalRecap, useSquadRecap, recapErrorStatus} from '../hooks/useRecap';
import {availableRecapYears, defaultRecapYear, isRecapYearInRange, isRecapYearSelectable} from '../lib/recapOpening';
import {SQUAD_COPY} from '../lib/recapCopy';
import {useGameUIStore} from '../store/useGameUIStore';
import SquadIcon from '../components/UI/SquadIcon';

interface RecapStateScreenProps {
    icon: ReactNode;
    title: string;
    description?: string;
    children?: ReactNode;
}

/** Écran plein cadre pour chargement, erreur et année vide (sans stories). */
function RecapStateScreen({icon, title, description, children}: RecapStateScreenProps) {
    return (
        <div
            className="relative flex h-full min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden bg-slate-950 px-6 text-center text-white"
            style={{
                paddingTop: 'max(1rem, var(--app-top-inset))',
                paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
            }}
        >
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                    backgroundImage:
                        'radial-gradient(110% 70% at 50% 0%, rgba(217, 119, 6, 0.38) 0%, rgba(2, 6, 23, 0) 65%)',
                }}
            />
            <div className="relative z-10 flex max-w-sm flex-col items-center">
                {icon}
                <h1 className="mt-4 text-2xl font-black tracking-tight">{title}</h1>
                {description ? (
                    <p className="mt-2 text-sm font-medium text-white/60">{description}</p>
                ) : null}
                {children ? <div className="mt-6 flex flex-col items-stretch gap-2">{children}</div> : null}
            </div>
        </div>
    );
}

function StateButton({
    onClick,
    children,
    variant = 'primary',
}: {
    onClick: () => void;
    children: ReactNode;
    variant?: 'primary' | 'ghost';
}) {
    const tone =
        variant === 'primary'
            ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-lg shadow-orange-500/25 hover:from-amber-300 hover:to-orange-400'
            : 'border border-white/20 bg-white/5 text-white hover:bg-white/10';
    return (
        <button
            type="button"
            onClick={onClick}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-extrabold transition motion-safe:active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${tone}`}
        >
            {children}
        </button>
    );
}

export default function Recap() {
    const navigate = useNavigate();
    const location = useLocation();
    const {year: yearParam, squadId: squadParam} = useParams<{year?: string; squadId?: string}>();
    const setRecapOpen = useGameUIStore((state) => state.setRecapOpen);

    // Le Bardex ne doit pas révéler une carte par-dessus les stories (C2).
    useEffect(() => {
        setRecapOpen(true);
        return () => setRecapOpen(false);
    }, [setRecapOpen]);

    // Date figée au montage : la règle d'ouverture ne bouge pas pendant la lecture.
    const now = useMemo(() => new Date(), []);
    const fallbackYear = defaultRecapYear(now);

    const squadMode = squadParam !== undefined;
    const squadYearParam = squadMode
        ? new URLSearchParams(location.search).get('year')
        : null;
    const parsedYear = squadMode
        ? (squadYearParam === null ? fallbackYear : Number(squadYearParam))
        : (yearParam === undefined ? fallbackYear : Number(yearParam));
    const yearInvalid = squadMode
        ? squadYearParam !== null && !isRecapYearSelectable(parsedYear, now)
        : !isRecapYearInRange(parsedYear, now);
    const year = yearInvalid ? fallbackYear : parsedYear;

    const parsedSquadId = squadParam === undefined ? null : Number(squadParam.replace(/^sq_/, ''));
    const squadInvalid =
        squadParam !== undefined &&
        (parsedSquadId === null || !Number.isInteger(parsedSquadId) || parsedSquadId <= 0);
    const routeSquadId = squadInvalid ? null : parsedSquadId;

    const personalQuery = usePersonalRecap(year, !squadMode);
    const personal = personalQuery.data;
    const {refetch: refetchPersonal} = personalQuery;

    // Rejouer remonte le viewer (clé React) pour repartir de la 1re story.
    const [replayNonce, setReplayNonce] = useState(0);

    const defaultSquadId = useMemo(() => {
        const squad = personal?.squads.find((item) => item.member_count >= 2);
        if (!squad) return null;
        const numericId = Number(squad.id.replace(/^sq_/, ''));
        return Number.isInteger(numericId) && numericId > 0 ? numericId : null;
    }, [personal]);

    // Sélecteur de squad : uniquement les squads à 2 membres ou plus.
    const squadOptions = useMemo(
        () => (personal ? personal.squads.filter((item) => item.member_count >= 2) : []),
        [personal],
    );
    const selectedSquadParam = useMemo(() => {
        if (squadMode) return null;
        const raw = new URLSearchParams(location.search).get('squad');
        if (raw === null) return null;
        const value = Number(raw);
        return Number.isInteger(value) && value > 0 ? value : null;
    }, [location.search, squadMode]);
    const selectedSquadId = useMemo(() => {
        if (selectedSquadParam === null) return null;
        const option = squadOptions.find(
            (item) => Number(item.id.replace(/^sq_/, '')) === selectedSquadParam,
        );
        return option ? selectedSquadParam : null;
    }, [squadOptions, selectedSquadParam]);

    const needsDefaultSquad = squadMode || (personal !== undefined && personal.totals.apero_count >= 1);
    const activeSquadId = needsDefaultSquad
        ? (routeSquadId ?? selectedSquadId ?? defaultSquadId)
        : null;
    const activeSquadOption = useMemo(
        () =>
            squadOptions.find(
                (item) => Number(item.id.replace(/^sq_/, '')) === activeSquadId,
            ) ?? null,
        [activeSquadId, squadOptions],
    );
    const squadQuery = useSquadRecap(activeSquadId, year);
    const {refetch: refetchSquad} = squadQuery;

    const closeRecap = useCallback(() => {
        // Entrée directe (lien partagé/reload) : pas d'historique applicatif à remonter.
        if (location.key === 'default') navigate('/dashboard', {replace: true});
        else navigate(-1);
    }, [location.key, navigate]);

    const replay = useCallback(() => {
        setReplayNonce((value) => value + 1);
    }, []);

    const goToYear = useCallback(
        (nextYear: number) => {
            // Navigation interne en replace : le geste retour iOS ferme le récap.
            navigate(nextYear === fallbackYear ? '/recap' : `/recap/${nextYear}`, {replace: true});
        },
        [fallbackYear, navigate],
    );

    const selectSquad = useCallback(
        (nextSquadId: number) => {
            if (nextSquadId === activeSquadId) return;
            const params = new URLSearchParams(location.search);
            params.set('squad', String(nextSquadId));
            // Replace : le geste retour iOS ferme le récap, pas l'historique des squads.
            navigate(`${location.pathname}?${params.toString()}`, {replace: true});
        },
        [activeSquadId, location.pathname, location.search, navigate],
    );

    const retry = useCallback(() => {
        void refetchPersonal();
        if (activeSquadId !== null) void refetchSquad();
    }, [activeSquadId, refetchPersonal, refetchSquad]);

    const retrySquadOnly = useCallback(() => {
        void refetchSquad();
    }, [refetchSquad]);

    const yearOptions = useMemo(
        () => (personal ? availableRecapYears(personal.available_years, now) : []),
        [personal, now],
    );

    const stories = useMemo<StoryDefinition[]>(() => {
        if (squadMode) {
            return squadQuery.data ? buildSquadRecapStories(squadQuery.data) : [];
        }
        if (!personal) return [];
        return buildRecapStories({
            personal,
            squad: squadQuery.data ?? null,
            squadError: squadQuery.isError,
            // Rechargement des classements après un échec : la carte finale
            // annonce « Chargement des classements… » au lieu de l'erreur.
            squadRetrying: squadQuery.errorUpdateCount > 0 && squadQuery.isFetching,
            // Le contenu suit les données affichées (placeholder compris).
            year: personal.period.year,
            onReplay: replay,
            onRetrySquad: retrySquadOnly,
        });
    }, [
        personal,
        squadMode,
        squadQuery.data,
        squadQuery.isError,
        squadQuery.errorUpdateCount,
        squadQuery.isFetching,
        replay,
        retrySquadOnly,
    ]);

    const squadPending = activeSquadId !== null && squadQuery.isPending;
    // Écran de chargement plein écran uniquement avant le premier affichage du
    // viewer : une reprise (Réessayer) ou un changement de squad ne démonte
    // plus les stories (position et pause conservées). Le drapeau est posé
    // pendant le rendu du viewer, gardé et convergent, sans effet ni boucle ;
    // la clé du viewer ne change pas.
    const [viewerShown, setViewerShown] = useState(false);
    // Le récap squad ne dépend pas du récap perso : il peut s'afficher même si
    // `/recap/me` échoue (seul le sélecteur d'année en a besoin).
    const loading = squadMode ? squadPending : personalQuery.isPending || (squadPending && !viewerShown);
    const blockingError = squadMode ? squadQuery.isError : personalQuery.isError;
    const blockingStatus = squadMode
        ? recapErrorStatus(squadQuery.error)
        : recapErrorStatus(personalQuery.error);
    const squadAccessDenied = squadMode && blockingStatus === 403;
    const squadNotFound = squadMode && blockingStatus === 404;
    const clientBlockingError = squadMode && (squadAccessDenied || squadNotFound);

    // URL invalide : normalisation en replace, sans perdre la squad demandée.
    if (squadInvalid) {
        return <Navigate to="/recap" replace/>;
    }
    if (yearInvalid) {
        return (
            <Navigate
                to={squadMode && squadParam ? `/recap/squad/${squadParam}` : '/recap'}
                replace
            />
        );
    }

    if (loading) {
        return (
            <RecapStateScreen
                icon={<Loader2 className="h-9 w-9 text-amber-300 motion-safe:animate-spin" aria-hidden="true"/>}
                title="Ton récap arrive…"
                description="On rassemble ton année BeerCall."
            />
        );
    }

    if (blockingError) {
        return (
            <RecapStateScreen
                icon={<RefreshCw className="h-9 w-9 text-amber-300" aria-hidden="true"/>}
                title={squadMode ? 'Classements indisponibles' : 'Impossible de charger ton récap'}
                description={
                    squadAccessDenied
                        ? 'Tu ne fais pas partie de cette squad.'
                        : squadNotFound
                            ? 'Squad introuvable.'
                            : 'Vérifie ta connexion puis réessaie.'
                }
            >
                {!clientBlockingError ? (
                    <StateButton onClick={retry}>
                        <RefreshCw className="h-4 w-4" aria-hidden="true"/>
                        Réessayer
                    </StateButton>
                ) : null}
                <StateButton onClick={closeRecap} variant="ghost">
                    Retour
                </StateButton>
            </RecapStateScreen>
        );
    }

    if (!squadMode && !personal) {
        return (
            <RecapStateScreen
                icon={<RefreshCw className="h-9 w-9 text-amber-300" aria-hidden="true"/>}
                title="Impossible de charger ton récap"
                description="Réessaie dans un instant."
            >
                <StateButton onClick={retry}>
                    <RefreshCw className="h-4 w-4" aria-hidden="true"/>
                    Réessayer
                </StateButton>
            </RecapStateScreen>
        );
    }

    // `/recap/:year` non proposée (année sans apéro, ou N avant décembre) → /recap.
    if (!squadMode && yearParam !== undefined && !yearOptions.includes(year)) {
        return <Navigate to="/recap" replace/>;
    }

    const personalEmpty =
        !squadMode && personal !== undefined && personal.totals.apero_count < 1;
    const squadData = squadQuery.data;
    // Une squad à un seul membre n'a pas de classement : on invite à la remplir.
    const squadInviteOnly = squadMode && squadData !== undefined && squadData.member_count < 2;
    const noStories = stories.length === 0;

    if (personalEmpty || noStories) {
        const isSquad = squadMode;
        return (
            <RecapStateScreen
                icon={<span className="text-5xl" aria-hidden="true">🍺</span>}
                title={
                    squadInviteOnly
                        ? SQUAD_COPY.inviteTitle
                        : isSquad
                            ? 'Pas encore de classement'
                            : 'Ton année commence ici'
                }
                description={
                    squadInviteOnly
                        ? SQUAD_COPY.inviteDescription
                        : isSquad
                            ? 'Aucun apéro ni achat à raconter cette année pour cette squad.'
                            : 'Aucun apéro rejoint cette année. On se retrouve au comptoir ?'
                }
            >
                <StateButton onClick={closeRecap}>Retour</StateButton>
                {!squadMode && yearOptions.length > 0 ? (
                    <div className="mt-1 flex flex-wrap justify-center gap-2">
                        {yearOptions.map((option) => (
                            <button
                                key={option}
                                type="button"
                                onClick={() => goToYear(option)}
                                className="flex min-h-11 items-center justify-center rounded-full border border-white/20 bg-white/5 px-4 text-sm font-extrabold text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                            >
                                {option}
                            </button>
                        ))}
                    </div>
                ) : null}
            </RecapStateScreen>
        );
    }

    const yearSelector =
        !squadMode && yearOptions.length > 1 && yearOptions.includes(year) ? (
            <select
                aria-label="Année du récap"
                value={year}
                onChange={(event) => {
                    goToYear(Number(event.target.value));
                }}
                className="h-11 shrink-0 rounded-full border border-white/20 bg-white/10 px-2 text-base font-extrabold text-white outline-none transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
                {yearOptions.map((option) => (
                    <option key={option} value={option} className="text-slate-900">
                        {option}
                    </option>
                ))}
            </select>
        ) : null;

    const squadSelector =
        !squadMode && squadOptions.length > 1 ? (
            <select
                aria-label="Squad du récap"
                value={activeSquadId ?? ''}
                onChange={(event) => {
                    selectSquad(Number(event.target.value));
                }}
                className="h-11 max-w-[12rem] min-w-0 shrink-0 truncate rounded-full border border-white/20 bg-white/10 px-2 text-base font-extrabold text-white outline-none transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
                {squadOptions.map((option) => (
                    <option
                        key={option.id}
                        value={Number(option.id.replace(/^sq_/, ''))}
                        className="text-slate-900"
                    >
                        {option.name}
                    </option>
                ))}
            </select>
        ) : null;

    const squadSelectorIcon =
        squadSelector && activeSquadOption ? (
            <span
                aria-hidden="true"
                className="flex h-11 w-6 shrink-0 items-center justify-center text-white/80"
            >
                <SquadIcon squadKey={activeSquadOption.icon} size={16}/>
            </span>
        ) : null;

    const squadPlaceholder = squadQuery.isPlaceholderData;

    const squadBack = squadMode ? (
        <button
            type="button"
            onClick={() => navigate('/recap', {replace: true})}
            aria-label="Revenir au récap perso"
            title="Récap perso"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition active:scale-95 hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
        >
            <ArrowLeft className="h-5 w-5" aria-hidden="true"/>
        </button>
    ) : null;

    const loadingIndicator = squadPlaceholder ? (
        <span
            role="status"
            aria-live="polite"
            className="flex h-11 w-6 shrink-0 items-center justify-center text-amber-300"
        >
            <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true"/>
            <span className="sr-only">Chargement des classements…</span>
        </span>
    ) : null;

    // Pas de seconde rangée vide quand la route n'a aucun sélecteur.
    const headerSelectors =
        yearSelector || squadSelectorIcon || squadSelector || squadBack || loadingIndicator ? (
            <>
                {yearSelector}
                {squadSelectorIcon}
                {squadSelector}
                {squadBack}
                {loadingIndicator}
            </>
        ) : undefined;

    // Le viewer est sur le point d'être affiché : les prochains chargements de
    // squad (reprise, changement de squad) ne repasseront plus par l'écran
    // plein écran. Réglage d'état pendant le rendu, gardé (une seule fois).
    if (!viewerShown) setViewerShown(true);

    return (
        <StoryViewer
            key={`${squadMode ? 'squad' : 'me'}:${year}:${replayNonce}`}
            stories={stories}
            onClose={closeRecap}
            headerSelectors={headerSelectors}
        />
    );
}
