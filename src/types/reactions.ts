/** Catalogue fermé des 6 réactions brassicoles BeerCall. */
export type ReactionId =
    | 'tchin'
    | 'pinte_dor'
    | 'gorge_seche'
    | 'pschitt'
    | 'faux_col'
    | 'moustache';

/** Anciens identifiants locaux, lisibles mais jamais proposés dans le picker. */
export type LegacyReactionId =
    | 'cul_sec'
    | 'cheers'
    | 'laugh'
    | 'heart'
    | 'surprise'
    | 'oops'
    | 'bravo';

export type StoredReactionId = ReactionId | LegacyReactionId;

/** Compteurs et sélection personnelle pour un contenu (message ou excuse). */
export interface ExcuseReactionState {
    counts: Partial<Record<StoredReactionId, number>>;
    mine: StoredReactionId | null;
}
