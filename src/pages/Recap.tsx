import {useCallback, useEffect, useMemo, type ReactNode} from 'react';
import {Navigate, useLocation, useNavigate, useParams} from 'react-router-dom';
import {ArrowLeft, Loader2, RefreshCw} from 'lucide-react';
import StoryViewer, {type StoryDefinition} from '../components/Recap/StoryViewer';
import {usePersonalRecap, useSquadRecap} from '../hooks/useRecap';
import {availableRecapYears, defaultRecapYear, isRecapYearInRange} from '../lib/recapOpening';
import {useGameUIStore} from '../store/useGameUIStore';
import type {PersonalRecap, SquadRecap} from '../types/recap';

/**
 * Données fournies au registre de stories.
 *
 * R3 remplace `buildPlaceholderStories` par ses cartes métier. Chaque story se
 * déclare avec `StoryDefinition` (voir `components/Recap/StoryViewer.tsx`) :
 * `{id, title, subtitle?, accent?, interactive?, render: ({reducedMotion}) => JSX}`.
 * Le builder reçoit le récap perso, le récap de la squad par défaut (ou null)
 * et les actions de fermeture / nouvelle tentative.
 */
export interface RecapStoryData {
    personal: PersonalRecap;
    squad: SquadRecap | null;
    /** La squad par défaut n'a pas pu être chargée : « Réessayer » sur la carte finale. */
    squadError: boolean;
    year: number;
    onClose: () => void;
    onRetrySquad: () => void;
}

type RecapStoryBuilder = (data: RecapStoryData) => StoryDefinition[];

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

function StoryPlaceholder({eyebrow, value, hint}: {eyebrow: string; value: string; hint?: string}) {
    return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-amber-300">{eyebrow}</p>
            <p className="mt-3 max-w-full break-words text-4xl leading-none font-black tracking-tight text-white">{value}</p>
            {hint ? <p className="mt-3 max-w-xs text-sm font-medium text-white/60">{hint}</p> : null}
            <p className="mt-8 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-white/40">
                Carte à venir (lot R3)
            </p>
        </div>
    );
}

function RetryPlaceholder({onRetry}: {onRetry: () => void}) {
    return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-red-300">Classements indisponibles</p>
            <p className="mt-3 max-w-xs text-sm font-medium text-white/60">
                Tes stories perso sont prêtes. Les classements de la squad n'ont pas pu être chargés.
            </p>
            <button
                type="button"
                onClick={onRetry}
                className="mt-6 flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-5 py-2.5 text-sm font-extrabold text-white transition motion-safe:active:scale-[0.98] hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
                <RefreshCw className="h-4 w-4" aria-hidden="true"/>
                Réessayer
            </button>
        </div>
    );
}

function FinalPlaceholder({year, total, onClose}: {year: number; total: number; onClose: () => void}) {
    return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-amber-300">Ton année {year}</p>
            <p className="mt-3 text-5xl leading-none font-black tracking-tight text-white">{total}</p>
            <p className="mt-1 text-sm font-bold uppercase tracking-widest text-white/50">apéros</p>
            <button
                type="button"
                onClick={onClose}
                className="mt-8 flex min-h-11 items-center justify-center rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-6 py-2.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-orange-500/25 transition motion-safe:active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
                Fermer le récap
            </button>
            <p className="mt-4 text-[10px] font-bold uppercase tracking-widest text-white/35">Carte finale à venir (lot R3)</p>
        </div>
    );
}

/** « arrêté au jj/mm » : date-heure dans le fuseau du récap. */
function formatPartialDate(iso: string, timeZone: string): string {
    try {
        return new Intl.DateTimeFormat('fr-FR', {
            day: '2-digit',
            month: '2-digit',
            timeZone,
        }).format(new Date(iso));
    } catch {
        return '';
    }
}

function buildPersonalPlaceholderStories(data: RecapStoryData): StoryDefinition[] {
    const {personal, squad, squadError, year, onClose, onRetrySquad} = data;
    const stories: StoryDefinition[] = [];
    if (personal.totals.apero_count < 1) return stories;

    const partial = personal.period.is_partial
        ? `Arrêté au ${formatPartialDate(personal.period.as_of, personal.period.timezone)}`
        : undefined;

    stories.push({
        id: 'intro',
        title: `Ton année BeerCall ${year}`,
        subtitle: partial,
        accent: '#D97706',
        render: () => (
            <StoryPlaceholder
                eyebrow="Bienvenue"
                value={personal.me.username}
                hint="Ton récap annuel, en stories."
            />
        ),
    });

    stories.push({
        id: 'key_numbers',
        title: 'Tes chiffres clés',
        accent: '#F59E0B',
        render: () => (
            <StoryPlaceholder
                eyebrow="Apéros rejoints"
                value={String(personal.totals.apero_count)}
                hint={`${personal.totals.friend_count} potes · ${personal.totals.squad_count} squads · ${personal.totals.bar_count} bars`}
            />
        ),
    });

    const first = personal.first_apero;
    const last = personal.last_apero;
    if (first) {
        stories.push({
            id: 'first_last',
            title: 'Premier et dernier apéro',
            accent: '#06B6D4',
            render: () => (
                <StoryPlaceholder
                    eyebrow="Premier apéro"
                    value={first.place_name ?? 'Un apéro'}
                    hint={
                        personal.totals.apero_count > 1 && last
                            ? `Dernier : ${last.place_name ?? 'un apéro'}`
                            : undefined
                    }
                />
            ),
        });
    }

    const bestFriend = personal.best_friends[0];
    if (bestFriend) {
        stories.push({
            id: 'best_friends',
            title: 'Tes meilleurs potes',
            accent: '#8B5CF6',
            render: () => (
                <StoryPlaceholder
                    eyebrow="Ton acolyte"
                    value={bestFriend.user.username}
                    hint={`${bestFriend.shared_count} apéros partagés`}
                />
            ),
        });
    }

    if (squad) {
        stories.push({
            id: 'squad_players',
            title: `Classements · ${squad.squad.name}`,
            accent: squad.squad.color,
            render: () => (
                <StoryPlaceholder
                    eyebrow="Squad"
                    value={`${squad.member_count} membres`}
                    hint={`${squad.apero_count} apéros en ${year}`}
                />
            ),
        });
    } else if (squadError) {
        stories.push({
            id: 'squad_error',
            title: 'Classements indisponibles',
            accent: '#EF4444',
            interactive: true,
            render: () => <RetryPlaceholder onRetry={onRetrySquad}/>,
        });
    }

    stories.push({
        id: 'final',
        title: "À l'année prochaine",
        accent: '#D97706',
        interactive: true,
        render: () => (
            <FinalPlaceholder year={year} total={personal.totals.apero_count} onClose={onClose}/>
        ),
    });

    return stories;
}

function buildSquadPlaceholderStories(
    squad: SquadRecap,
    year: number,
    onClose: () => void,
): StoryDefinition[] {
    if (squad.apero_count < 1 || squad.member_count < 2) return [];

    return [
        {
            id: 'squad_players',
            title: `Joueurs · ${squad.squad.name}`,
            accent: squad.squad.color,
            render: () => (
                <StoryPlaceholder
                    eyebrow="Classement joueurs"
                    value={`${squad.players.length} joueurs`}
                    hint={`${squad.apero_count} apéros en ${year}`}
                />
            ),
        },
        {
            id: 'squad_piscine',
            title: `Piscine · ${squad.squad.name}`,
            accent: '#06B6D4',
            render: () => (
                <StoryPlaceholder
                    eyebrow="La piscine"
                    value={`${squad.piscine.length} nageurs`}
                    hint="Classement à venir dans la carte finale."
                />
            ),
        },
        {
            id: 'squad_spenders',
            title: `Boutique · ${squad.squad.name}`,
            accent: '#F59E0B',
            render: () => (
                <StoryPlaceholder
                    eyebrow="Capsules dépensées"
                    value={`${squad.spenders.length} membres`}
                    hint="Au prix actuel des skins."
                />
            ),
        },
        {
            id: 'squad_hibernation',
            title: `Hibernation · ${squad.squad.name}`,
            accent: '#8B5CF6',
            interactive: true,
            render: () => (
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
                    <StoryPlaceholder
                        eyebrow="La plus longue hibernation"
                        value={`${squad.hibernation.length} membres`}
                        hint="Carte à venir dans le lot R3."
                    />
                    <button
                        type="button"
                        onClick={onClose}
                        className="mt-4 flex min-h-11 items-center justify-center rounded-full bg-white/10 px-5 py-2.5 text-sm font-extrabold text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                    >
                        Fermer
                    </button>
                </div>
            ),
        },
    ];
}

// R3 : remplacer ce builder par le registre des cartes métier.
const buildPlaceholderStories: RecapStoryBuilder = (data) => buildPersonalPlaceholderStories(data);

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

    const parsedYear = yearParam === undefined ? fallbackYear : Number(yearParam);
    const yearInvalid = !isRecapYearInRange(parsedYear, now);
    const year = yearInvalid ? fallbackYear : parsedYear;

    const parsedSquadId = squadParam === undefined ? null : Number(squadParam.replace(/^sq_/, ''));
    const squadInvalid =
        squadParam !== undefined &&
        (parsedSquadId === null || !Number.isInteger(parsedSquadId) || parsedSquadId <= 0);
    const routeSquadId = squadInvalid ? null : parsedSquadId;
    const squadMode = squadParam !== undefined;

    const personalQuery = usePersonalRecap(year);
    const personal = personalQuery.data;
    const {refetch: refetchPersonal} = personalQuery;

    const defaultSquadId = useMemo(() => {
        const squad = personal?.squads.find((item) => item.member_count >= 2);
        if (!squad) return null;
        const numericId = Number(squad.id.replace(/^sq_/, ''));
        return Number.isInteger(numericId) && numericId > 0 ? numericId : null;
    }, [personal]);

    const needsDefaultSquad = squadMode || (personal !== undefined && personal.totals.apero_count >= 1);
    const activeSquadId = needsDefaultSquad ? (routeSquadId ?? defaultSquadId) : null;
    const squadQuery = useSquadRecap(activeSquadId, year);
    const {refetch: refetchSquad} = squadQuery;

    const closeRecap = useCallback(() => {
        // Entrée directe (lien partagé/reload) : pas d'historique applicatif à remonter.
        if (location.key === 'default') navigate('/dashboard', {replace: true});
        else navigate(-1);
    }, [location.key, navigate]);

    const goToYear = useCallback(
        (nextYear: number) => {
            // Navigation interne en replace : le geste retour iOS ferme le récap.
            navigate(nextYear === fallbackYear ? '/recap' : `/recap/${nextYear}`, {replace: true});
        },
        [fallbackYear, navigate],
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
            return squadQuery.data
                ? buildSquadPlaceholderStories(squadQuery.data, year, closeRecap)
                : [];
        }
        if (!personal) return [];
        return buildPlaceholderStories({
            personal,
            squad: squadQuery.data ?? null,
            squadError: squadQuery.isError,
            year,
            onClose: closeRecap,
            onRetrySquad: retrySquadOnly,
        });
    }, [
        personal,
        squadMode,
        squadQuery.data,
        squadQuery.isError,
        year,
        closeRecap,
        retrySquadOnly,
    ]);

    const squadPending = activeSquadId !== null && squadQuery.isPending;
    // Le récap squad ne dépend pas du récap perso : il peut s'afficher même si
    // `/recap/me` échoue (seul le sélecteur d'année en a besoin).
    const loading = squadMode ? squadPending : personalQuery.isPending || squadPending;
    const blockingError = squadMode ? squadQuery.isError : personalQuery.isError;

    // URL invalide : on normalise toujours vers /recap, en replace.
    if (yearInvalid || squadInvalid) {
        return <Navigate to="/recap" replace/>;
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
                title="Impossible de charger ton récap"
                description="Vérifie ta connexion puis réessaie."
            >
                <StateButton onClick={retry}>
                    <RefreshCw className="h-4 w-4" aria-hidden="true"/>
                    Réessayer
                </StateButton>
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
    const squadEmpty = squadMode && squadData !== undefined && squadData.apero_count < 1;
    const noStories = stories.length === 0;

    if (personalEmpty || squadEmpty || noStories) {
        const isSquad = squadMode;
        return (
            <RecapStateScreen
                icon={<span className="text-5xl" aria-hidden="true">🍺</span>}
                title={isSquad ? 'Pas encore de classement' : 'Ton année commence ici'}
                description={
                    isSquad
                        ? 'Il faut au moins deux membres et un apéro pour débloquer les classements de la squad.'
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
        !squadMode && yearOptions.includes(year) ? (
            <select
                aria-label="Année du récap"
                value={year}
                onChange={(event) => {
                    goToYear(Number(event.target.value));
                }}
                className="h-11 rounded-full border border-white/20 bg-white/10 px-2 text-sm font-extrabold text-white outline-none transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
                {yearOptions.map((option) => (
                    <option key={option} value={option} className="text-slate-900">
                        {option}
                    </option>
                ))}
            </select>
        ) : null;

    const squadBack = squadMode ? (
        <button
            type="button"
            onClick={() => navigate('/recap', {replace: true})}
            aria-label="Revenir au récap perso"
            title="Récap perso"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition active:scale-95 hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
        >
            <ArrowLeft className="h-5 w-5" aria-hidden="true"/>
        </button>
    ) : null;

    return (
        <StoryViewer
            stories={stories}
            onClose={closeRecap}
            headerActions={
                <>
                    {squadBack}
                    {yearSelector}
                </>
            }
        />
    );
}
