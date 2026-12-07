/**
 * Personnalité apéro — fonction pure front (contrat R0 §14.10).
 *
 * Règles de présentation uniquement : aucune donnée supplémentaire de l'API,
 * aucun appel réseau. La première règle vraie gagne. Aucun ratio n'est calculé
 * avec un dénominateur nul.
 */

import {PERSONALITY_ARCHETYPES} from './recapCopy';
import type {RecapReaction, RecapTotals} from '../types/recap';

export type PersonalityKey =
    | 'newcomer'
    | 'ghost'
    | 'swimmer'
    | 'leader'
    | 'sprinter'
    | 'night_owl'
    | 'explorer'
    | 'pillar'
    | 'regular';

export interface Personality {
    key: PersonalityKey;
    name: string;
    emoji: string;
    phrase: string;
}

/**
 * Archétype de l'année.
 *
 * Notations du contrat : J = apero_count, D = declined_count,
 * U = unanswered_count, S = J + D + U, H = hosted_count.
 */
export function getRecapPersonality(
    totals: RecapTotals,
    reaction: RecapReaction | null,
): Personality {
    const joined = totals.apero_count;
    const declined = totals.declined_count;
    const unanswered = totals.unanswered_count;
    const total = joined + declined + unanswered;
    const hosted = totals.hosted_count;

    let key: PersonalityKey;

    // Prio 1 — Le Petit Nouveau
    if (joined < 3) {
        key = 'newcomer';
    // Prio 2 — Le Fantôme (dodo majoritaire)
    } else if (total > 0 && unanswered / total >= 0.5) {
        key = 'ghost';
    // Prio 3 — Le Nageur (piscine)
    } else if (total > 0 && declined / total >= 0.3) {
        key = 'swimmer';
    // Prio 4 — Le Meneur
    } else if (joined > 0 && hosted >= 3 && hosted / joined >= 0.4) {
        key = 'leader';
    // Prio 5 — Le Sprinteur du comptoir
    } else if (
        reaction !== null &&
        reaction.sample_count >= 3 &&
        reaction.average_seconds <= 600
    ) {
        key = 'sprinter';
    // Prio 6 — Le Noctambule
    } else if (joined > 0 && totals.night_count / joined >= 0.4) {
        key = 'night_owl';
    // Prio 7 — L'Explorateur
    } else if (joined > 0 && totals.bar_count >= 4 && totals.bar_count / joined >= 0.5) {
        key = 'explorer';
    // Prio 8 — Le Pilier
    } else if (joined >= 12) {
        key = 'pillar';
    // Prio 9 — L'Habitué
    } else {
        key = 'regular';
    }

    const copy = PERSONALITY_ARCHETYPES[key];
    return {key, name: copy.name, emoji: copy.emoji, phrase: copy.phrase};
}
