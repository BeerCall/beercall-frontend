/**
 * Textes FR du Récap annuel (stories) — source unique du ton.
 *
 * Ton « Wrapped » : taquin et bienveillant, jamais humiliant (piscine/dodo).
 * Les formats de dates suivent le contrat R0 §14.2 :
 * - `*_at` (date-heure ISO avec offset) → `timeZone: period.timezone` ;
 * - `*_date` (`YYYY-MM-DD`, jour local) → `timeZone: 'UTC'`.
 */

import type {PersonalityKey} from './recapPersonality';

/** Pluriel FR simple : 0 et 1 restent au singulier. */
export function plural(count: number, singular: string, pluralForm?: string): string {
    return count > 1 ? (pluralForm ?? `${singular}s`) : singular;
}

/** « 4 apéros », « 1 apéro ». */
export function withCount(count: number, singular: string, pluralForm?: string): string {
    return `${count} ${plural(count, singular, pluralForm)}`;
}

function safeFormat(
    options: Intl.DateTimeFormatOptions,
    iso: string,
    timeZone: string,
): string {
    try {
        return new Intl.DateTimeFormat('fr-FR', {...options, timeZone}).format(new Date(iso));
    } catch {
        return '';
    }
}

/** Date-heure (`*_at`) → « 3 mars » dans le fuseau du récap. */
export function formatDayMonth(iso: string, timeZone: string): string {
    return safeFormat({day: 'numeric', month: 'long'}, iso, timeZone);
}

/** Date-heure (`*_at`) → « 3 mars 2026 ». */
export function formatDayMonthYear(iso: string, timeZone: string): string {
    return safeFormat({day: 'numeric', month: 'long', year: 'numeric'}, iso, timeZone);
}

/** Date-heure (`*_at`) → « 07/12 » (mention « arrêté au »). */
export function formatShortDate(iso: string, timeZone: string): string {
    return safeFormat({day: '2-digit', month: '2-digit'}, iso, timeZone);
}

function parseDateOnly(value: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? null : date;
}

/** Date seule (`*_date`) → « 13 juillet », en UTC (jamais de décalage J-1). */
export function formatDateOnly(value: string): string {
    const date = parseDateOnly(value);
    if (!date) return '';
    return safeFormat({day: 'numeric', month: 'long'}, date.toISOString(), 'UTC');
}

/** Date seule (`*_date`) → « mardi 14 juillet ». */
export function formatDateOnlyWithWeekday(value: string): string {
    const date = parseDateOnly(value);
    if (!date) return '';
    return safeFormat({weekday: 'long', day: 'numeric', month: 'long'}, date.toISOString(), 'UTC');
}

/**
 * Semaine rush : libellé du lundi de la semaine (jamais de numéro ISO, C8).
 * « Semaine du 13 juillet ».
 */
export function rushWeekLabel(startDate: string): string {
    const start = formatDateOnly(startDate);
    return start ? `Semaine du ${start}` : 'Ta semaine la plus chargée';
}

/** « du 13 au 19 juillet » / « du 30 juin au 6 juillet ». */
export function formatDateOnlyRange(startDate: string, endDate: string): string {
    const start = parseDateOnly(startDate);
    const end = parseDateOnly(endDate);
    if (!start || !end) return '';
    const sameMonth =
        start.getUTCFullYear() === end.getUTCFullYear() && start.getUTCMonth() === end.getUTCMonth();
    if (sameMonth) {
        return `du ${start.getUTCDate()} au ${end.getUTCDate()} ${formatDateOnly(endDate)}`;
    }
    return `du ${formatDateOnly(startDate)} au ${formatDateOnly(endDate)}`;
}

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

/** `weekday` 1 (lundi)..7 → « jeudi ». */
export function formatWeekday(weekday: number): string {
    return WEEKDAYS[weekday - 1] ?? '';
}

/** Heure locale 0..23 → « 20 h ». */
export function formatHour(hour: number): string {
    return `${hour} h`;
}

/** Durée en secondes → « 48 s », « 12 min », « 1 h 05 ». */
export function formatDuration(seconds: number): string {
    const safe = Math.max(0, Math.round(seconds));
    if (safe < 60) return `${safe} s`;
    if (safe < 3600) {
        const minutes = Math.floor(safe / 60);
        const rest = safe % 60;
        return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
    }
    const hours = Math.floor(safe / 3600);
    const minutes = Math.round((safe % 3600) / 60);
    return minutes === 0 ? `${hours} h` : `${hours} h ${String(minutes).padStart(2, '0')}`;
}

/** Ratio 0..1 → « 55 % ». */
export function formatRatio(ratio: number | null): string {
    if (ratio === null || !Number.isFinite(ratio)) return '';
    return `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)} %`;
}

/** Rang de compétition → « 1er », « 2e ». */
export function formatRank(rank: number): string {
    return rank === 1 ? '1er' : `${rank}e`;
}

/** Rang + égalité partagée → « 2e ex æquo ». */
export function formatRankLabel(rank: number, tied: boolean): string {
    return tied ? `${formatRank(rank)} ex æquo` : formatRank(rank);
}

/** Mention « arrêté au jj/mm » (année en cours). */
export function partialLabel(asOf: string, timeZone: string): string {
    const date = formatShortDate(asOf, timeZone);
    return date ? `Arrêté au ${date}` : '';
}

/* ------------------------------------------------------------------ */
/* Stories perso                                                       */
/* ------------------------------------------------------------------ */

export const INTRO_COPY = {
    kicker: 'Ton année BeerCall',
    greeting: (username: string) => `Salut ${username}`,
    summary: (count: number) => `${withCount(count, 'apéro', 'apéros')} plus tard…`,
    tease: 'Ton année, en stories. Accroche-toi.',
    singleApero: 'Une année qui commence à peine. On remet ça bientôt ?',
} as const;

export const KEY_NUMBERS_COPY = {
    title: 'Tes chiffres clés',
    subtitle: 'La saison en un coup d’œil.',
    labels: {
        aperos: 'Apéros',
        hosted: 'Lancés',
        friends: 'Potes',
        squads: 'Squads',
        bars: 'Bars',
        cities: 'Villes',
    },
} as const;

export const FIRST_LAST_COPY = {
    first: 'Ton premier apéro',
    last: 'Ton dernier apéro',
    firstTaunt: 'Tout a commencé là.',
    lastTaunt: 'On remet ça quand ?',
    single: 'Il faut bien commencer quelque part.',
    noPlace: 'Un apéro quelque part',
} as const;

export const BEST_FRIENDS_COPY = {
    title: (count: number) =>
        count >= 3 ? 'Ton trio de choc' : count === 2 ? 'Ton duo de choc' : 'Ton acolyte',
    subtitle: 'Vos comptoirs communs.',
    shared: (count: number) => `${withCount(count, 'apéro', 'apéros')} ensemble`,
} as const;

export const RUSH_WEEK_COPY = {
    title: 'Ta semaine rush',
    subtitle: 'La semaine où tout s’est enchaîné.',
    weekCount: (count: number) => `${withCount(count, 'apéro', 'apéros')} cette semaine-là`,
    peakDay: (label: string, count: number) =>
        `Ton jour de pointe : ${label} (${withCount(count, 'apéro', 'apéros')}).`,
    taunt: 'Ton foie a demandé un avocat.',
} as const;

export const FAVORITE_PLACE_COPY = {
    title: 'Ton QG',
    subtitle: 'Le bar qui te connaît par cœur.',
    nameKicker: 'Ton rendez-vous fétiche',
    visits: (count: number) => withCount(count, 'visite', 'visites'),
    bars: (count: number) => withCount(count, 'bar', 'bars'),
    bardexKicker: 'Bardex',
    bardexTitle: 'Ta plus belle prise',
    captures: (count: number) => withCount(count, 'carte', 'cartes'),
    capturedOn: (label: string) => (label ? `Capturée le ${label}` : 'Capturée cette année'),
} as const;

export const HABITS_COPY = {
    title: 'Tes habitudes',
    subtitle: 'On a repéré le rythme.',
    weekday: (weekday: string) => `Tu es plutôt ${weekday}`,
    hour: (hour: string) => `Vers ${hour}`,
    weekdayCount: (count: number) => `${withCount(count, 'apéro', 'apéros')} ce jour-là`,
    hourCount: (count: number) => `${withCount(count, 'apéro', 'apéros')} sur ce créneau`,
    reactionTitle: 'Le plus rapide au comptoir',
    reactionAverage: (duration: string) => `${duration} en moyenne pour dire oui`,
    reactionBest: (duration: string) => `Ton record : ${duration}`,
    reactionSamples: (count: number) => `sur ${withCount(count, 'appel', 'appels')}`,
    reactionTaunt: 'Tu réponds avant que la mousse retombe.',
} as const;

export const STREAK_COPY = {
    title: 'Ta série',
    subtitle: 'Sans jamais rater un appel.',
    count: (count: number) => withCount(count, 'apéro', 'apéros'),
    inSquad: (squadName: string) => `d’affilée dans ${squadName}`,
    range: (from: string, to: string) => `Du ${from} au ${to}`,
} as const;

export const HIBERNATION_COPY = {
    title: 'Ta grande hibernation',
    subtitle: 'Le dodo, ça se respecte.',
    days: (days: number) => withCount(days, 'jour', 'jours'),
    range: (from: string, to: string) => `Du ${from} au ${to}`,
    taunt: 'On garde ta place au comptoir.',
    unansweredKicker: 'Côté squad',
    unanswered: (count: number) =>
        `${withCount(count, 'apéro', 'apéros')} sans réponse de ta part`,
    unansweredTaunt: 'Personne ne t’en veut. Enfin… presque.',
} as const;

export const PERSONALITY_COPY = {
    title: 'Ta personnalité apéro',
    subtitle: 'Verdict de la saison.',
    chips: {
        joined: (count: number) => withCount(count, 'apéro', 'apéros'),
        hosted: (count: number) => `${count} lancé${count > 1 ? 's' : ''}`,
        declined: (count: number) => `${count} piscine${count > 1 ? 's' : ''}`,
    },
} as const;

export const PERSONALITY_ARCHETYPES: Record<
    PersonalityKey,
    {name: string; emoji: string; phrase: string}
> = {
    newcomer: {
        name: 'Le Petit Nouveau',
        emoji: '🌱',
        phrase: 'Tout juste arrivé, déjà au comptoir. L’année prochaine, tu fais trembler les stats.',
    },
    ghost: {
        name: 'Le Fantôme',
        emoji: '👻',
        phrase: 'Tu apparais, tu disparais. La squad a appris à ne plus te chercher… ou presque.',
    },
    swimmer: {
        name: 'Le Nageur',
        emoji: '🏊',
        phrase: 'La piscine, c’est ton deuxième domicile. Et on t’aime quand même.',
    },
    leader: {
        name: 'Le Meneur',
        emoji: '📣',
        phrase: 'C’est toi qui lances l’appel. La squad suit, le bar aussi.',
    },
    sprinter: {
        name: 'Le Sprinteur du comptoir',
        emoji: '⚡',
        phrase: 'Tu réponds plus vite que ton ombre. Le comptoir n’a même pas le temps de se réchauffer.',
    },
    night_owl: {
        name: 'Le Noctambule',
        emoji: '🌙',
        phrase: 'Le vrai apéro commence quand les autres rentrent. La lune est ta témoin.',
    },
    explorer: {
        name: 'L’Explorateur',
        emoji: '🧭',
        phrase: 'Aucun bar ne t’échappe. Ton GPS, c’est la soif de découverte.',
    },
    pillar: {
        name: 'Le Pilier',
        emoji: '🏛️',
        phrase: 'Présent à chaque tournée : la squad peut bâtir dessus.',
    },
    regular: {
        name: 'L’Habitué',
        emoji: '🍺',
        phrase: 'Ni le plus fou, ni le plus sage : juste toujours là quand il faut.',
    },
};

/* ------------------------------------------------------------------ */
/* Stories de squad                                                    */
/* ------------------------------------------------------------------ */

export const SQUAD_COPY = {
    squadAperos: (count: number) => `${withCount(count, 'apéro', 'apéros')} de squad cette année`,
    playersTitle: 'Classement des joueurs',
    playersSubtitle: 'Score annuel : lancés, rejoints, esquives.',
    score: (count: number) => `${count} pts`,
    joined: (count: number) => withCount(count, 'apéro', 'apéros'),
    piscineTitle: 'La piscine',
    piscineSubtitle: 'Le nombre de refus, avec le ratio en sous-titre.',
    piscineTaunt: 'Le maître-nageur officiel de la squad.',
    piscineEmpty: 'Personne n’a nagé cette année. La squad est increvable.',
    declined: (count: number) => withCount(count, 'refus', 'refus'),
    ratio: (ratio: string) => (ratio ? `${ratio} de ses réponses` : 'Aucune réponse encore'),
    spendersTitle: 'La boutique',
    spendersSubtitle: 'Capsules dépensées, au prix actuel.',
    spendersTaunt: 'Le mécène de la boutique.',
    spendersEmpty: 'Personne n’a craqué en boutique cette année.',
    capsules: (count: number) => `${count} capsules`,
    items: (count: number) => withCount(count, 'article', 'articles'),
    hibernationTitle: 'L’hibernation',
    hibernationSubtitle: 'Qui a le plus dormi entre deux apéros.',
    hibernationEmpty: 'Personne n’a hiberné. Cette squad ne dort jamais.',
    hibernationTaunt: 'Champion toutes catégories du dodo.',
    hibernationDays: (days: number) => withCount(days, 'jour', 'jours'),
    hibernationRange: (from: string, to: string) => `Du ${from} au ${to}`,
    dormeurStateSingle: '1 seul apéro',
    dormeurStateNever: 'jamais venu',
    dormeursTitle: 'Les dormeurs',
    moreDormeurs: (count: number) => `+ ${withCount(count, 'autre', 'autres')}`,
    myRow: 'Toi',
    inviteTitle: 'Invite tes potes',
    inviteDescription: 'Les classements s’ouvrent dès que la squad compte deux membres.',
    inviteHint: 'Invite tes potes pour débloquer les classements.',
    emptyTitle: 'Personne',
} as const;

export const FINAL_COPY = {
    kicker: 'Ton année BeerCall',
    totalLabel: (count: number) => withCount(count, 'apéro', 'apéros'),
    taunt: 'On se retrouve au comptoir.',
    bestFriend: (username: string) => `Avec ${username} en tête d’affiche`,
    favoritePlace: (name: string) => `Ton QG : ${name}`,
    replay: 'Rejouer',
    rankings: 'Classements',
    retry: 'Réessayer',
    squadLoading: 'Chargement des classements…',
    squadError: 'Les classements de la squad n’ont pas pu être chargés.',
    noSquad: 'Invite tes potes pour débloquer les classements.',
    close: 'Fermer',
} as const;
