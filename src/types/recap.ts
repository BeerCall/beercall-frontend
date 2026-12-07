/**
 * Récap annuel — miroir EXACT de `schemas/recap.py` (contrat R0 §14.4).
 * Les clés restent en snake_case : elles viennent directement de l'API.
 *
 * Toute évolution du contrat doit modifier à la fois le backend et ce fichier.
 */

import type {AvatarSprites} from './avatar';
import type {BarRarity} from './bardex';

export interface RecapPeriod {
    year: number;
    /** Fuseau effectif, après repli serveur. */
    timezone: string;
    /** Date-heure incluse. */
    from: string;
    /** Date-heure exclue. */
    to: string;
    /** Instant du calcul. */
    as_of: string;
    /** `as_of < to` : l'année n'est pas terminée. */
    is_partial: boolean;
}

export interface RecapUser {
    /** Format `u_{id}`. */
    id: string;
    username: string;
    avatar_sprites: AvatarSprites;
}

export interface RecapSquadRef {
    /** Format `sq_{id}`. */
    id: string;
    name: string;
    icon: string;
    /** `#RRGGBB`. */
    color: string;
}

export interface RecapMySquad extends RecapSquadRef {
    /** Mes apéros rejoints dans l'année. */
    my_apero_count: number;
    member_count: number;
}

export interface RecapTotals {
    /** Apéros rejoints. */
    apero_count: number;
    /** Apéros lancés. */
    hosted_count: number;
    /** Piscine : refus. */
    declined_count: number;
    /** Dodo : apéros éligibles clos sans réponse. */
    unanswered_count: number;
    night_count: number;
    /** Co-participants distincts. */
    friend_count: number;
    /** Squads avec au moins un apéro rejoint. */
    squad_count: number;
    /** Bar_id distincts des apéros rejoints. */
    bar_count: number;
    /** Villes distinctes de ces bars. */
    city_count: number;
}

export interface RecapAperoMoment {
    started_at: string;
    /** Nom du bar, sinon location_name (nom de l'apéro). */
    place_name: string | null;
    squad: RecapSquadRef;
}

export interface RecapFriend {
    rank: number;
    user: RecapUser;
    shared_count: number;
    last_shared_at: string;
}

export interface RecapRushWeek {
    /** max(lundi local, 1er janvier). */
    start_date: string;
    /** min(dimanche local, 31 décembre). */
    end_date: string;
    apero_count: number;
}

export interface RecapPeakDay {
    date: string;
    apero_count: number;
}

export interface RecapFavoritePlace {
    kind: 'bar' | 'name';
    name: string;
    visit_count: number;
    /** null si kind = 'name'. */
    bar_id: string | null;
    /** Emoji du bar. */
    icon: string | null;
    city: string | null;
    /** Seulement si une capture révélée de ce bar existe. */
    thumb_url: string | null;
}

export interface RecapBardexCard {
    bar_id: string;
    name: string;
    icon: string;
    city: string;
    rarity: BarRarity;
    rarity_label: string;
    thumb_url: string | null;
    captured_at: string;
}

export interface RecapBardex {
    capture_count: number;
    /** null si 0 capture. */
    best_card: RecapBardexCard | null;
}

export interface RecapFavoriteWeekday {
    /** 1 (lundi) .. 7. */
    weekday: number;
    apero_count: number;
}

export interface RecapFavoriteHour {
    /** 0 .. 23. */
    hour: number;
    apero_count: number;
}

export interface RecapReaction {
    average_seconds: number;
    best_seconds: number;
    /** sample ≥ 1. */
    sample_count: number;
}

export interface RecapStreak {
    /** count ≥ 1. */
    count: number;
    squad: RecapSquadRef;
    from_at: string;
    to_at: string;
}

export interface RecapHibernation {
    /** days ≥ 0. */
    days: number;
    from_at: string;
    to_at: string;
}

export interface PersonalRecap {
    period: RecapPeriod;
    /** Décroissant, fuseau effectif, années ≥ 2024 avec ≥ 1 apéro rejoint. */
    available_years: number[];
    me: RecapUser;
    /** Toutes mes squads actuelles. */
    squads: RecapMySquad[];
    totals: RecapTotals;
    first_apero: RecapAperoMoment | null;
    /** = first_apero si un seul apéro. */
    last_apero: RecapAperoMoment | null;
    /** 0 à 3. */
    best_friends: RecapFriend[];
    rush_week: RecapRushWeek | null;
    /** Sur toute l'année. */
    peak_day: RecapPeakDay | null;
    favorite_place: RecapFavoritePlace | null;
    bardex: RecapBardex;
    favorite_weekday: RecapFavoriteWeekday | null;
    favorite_hour: RecapFavoriteHour | null;
    reaction: RecapReaction | null;
    longest_streak: RecapStreak | null;
    unanswered_streak: RecapStreak | null;
    /** null si < 2 apéros rejoints. */
    hibernation: RecapHibernation | null;
}

export interface RecapPlayerRank {
    rank: number;
    user: RecapUser;
    /** 50 * hosted + 30 * joined + 5 * declined. */
    score: number;
    hosted_count: number;
    joined_count: number;
    declined_count: number;
}

export interface RecapPoolRank {
    rank: number;
    user: RecapUser;
    declined_count: number;
    /** declined / (joined + declined), null si 0/0. */
    ratio: number | null;
}

export interface RecapSpenderRank {
    rank: number;
    user: RecapUser;
    capsules: number;
    item_count: number;
}

export interface RecapHibernationRank {
    /** null si state != 'ranked'. */
    rank: number | null;
    user: RecapUser;
    state: 'ranked' | 'single_apero' | 'never_came';
    days: number | null;
    from_at: string | null;
    to_at: string | null;
}

export interface SquadRecap {
    period: RecapPeriod;
    squad: RecapSquadRef;
    /** Format `u_{id}`. */
    me_id: string;
    member_count: number;
    /** Apéros comptés de la squad. */
    apero_count: number;
    players: RecapPlayerRank[];
    piscine: RecapPoolRank[];
    spenders: RecapSpenderRank[];
    hibernation: RecapHibernationRank[];
}
