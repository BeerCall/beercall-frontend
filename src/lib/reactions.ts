import type { ReactionId } from '../types/reactions';

/**
 * Catalogue fermé partagé par le chat et la Piscine.
 * Les identifiants sont stables et ne doivent jamais être renommés :
 * ils sont persistés dans Firebase (chat) et en base (excuses).
 */
export const REACTION_IDS: readonly ReactionId[] = [
    'cheers',
    'laugh',
    'heart',
    'surprise',
    'oops',
    'bravo',
];

export const REACTION_LABELS: Record<ReactionId, string> = {
    cheers: 'Trinquer',
    laugh: 'Rire',
    heart: 'Cœur',
    surprise: 'Surprise',
    oops: 'Oups',
    bravo: 'Bravo',
};

export function isReactionId(value: unknown): value is ReactionId {
    return typeof value === 'string' && (REACTION_IDS as readonly string[]).includes(value);
}

/** Compte les réactions valides d'un message, en ignorant toute valeur inconnue. */
export function countReactions(reactions: Record<string, string> | null | undefined): Partial<Record<ReactionId, number>> {
    const counts: Partial<Record<ReactionId, number>> = {};
    if (!reactions) return counts;
    for (const value of Object.values(reactions)) {
        if (!isReactionId(value)) continue;
        counts[value] = (counts[value] ?? 0) + 1;
    }
    return counts;
}
