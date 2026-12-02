import type { LegacyReactionId, ReactionId, StoredReactionId } from '../types/reactions';

/**
 * Catalogue fermé partagé par le chat et la Piscine.
 * Les identifiants sont stables et ne doivent jamais être renommés : ils sont
 * persistés dans Firebase (chat) et en base (excuses).
 */
export const REACTION_IDS: readonly ReactionId[] = [
    'tchin',
    'pinte_dor',
    'gorge_seche',
    'pschitt',
    'faux_col',
    'moustache',
];

export const REACTION_LABELS: Record<ReactionId, string> = {
    tchin: 'Tchin',
    pinte_dor: 'Pinte d’Or',
    gorge_seche: 'Gorge Sèche',
    pschitt: 'Pschitt !',
    faux_col: 'Faux-Col',
    moustache: 'Moustache',
};

/** Anciens compteurs locaux : affichage/nettoyage seulement, jamais ajoutés. */
export const LEGACY_REACTION_IDS: readonly LegacyReactionId[] = [
    'cul_sec',
    'cheers',
    'laugh',
    'heart',
    'surprise',
    'oops',
    'bravo',
];

export const LEGACY_REACTION_LABELS: Record<LegacyReactionId, string> = {
    cul_sec: 'Cul-Sec (ancien)',
    cheers: 'Trinquer (ancien)',
    laugh: 'Rire (ancien)',
    heart: 'Cœur (ancien)',
    surprise: 'Surprise (ancienne)',
    oops: 'Oups (ancien)',
    bravo: 'Bravo (ancien)',
};

export function isReactionId(value: unknown): value is ReactionId {
    return typeof value === 'string' && (REACTION_IDS as readonly string[]).includes(value);
}

export function isLegacyReactionId(value: unknown): value is LegacyReactionId {
    return typeof value === 'string' && (LEGACY_REACTION_IDS as readonly string[]).includes(value);
}

export function isStoredReactionId(value: unknown): value is StoredReactionId {
    return isReactionId(value) || isLegacyReactionId(value);
}

/** Compte les réactions valides (6 nouvelles + héritage lisible) sans les confondre. */
export function countReactions(
    reactions: Record<string, string> | null | undefined,
): Partial<Record<StoredReactionId, number>> {
    const counts: Partial<Record<StoredReactionId, number>> = {};
    if (!reactions) return counts;
    for (const value of Object.values(reactions)) {
        if (!isStoredReactionId(value)) continue;
        counts[value] = (counts[value] ?? 0) + 1;
    }
    return counts;
}
