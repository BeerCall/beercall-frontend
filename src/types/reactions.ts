/** Catalogue fermé des réactions originales BeerCall. */
export type ReactionId = 'cheers' | 'laugh' | 'heart' | 'surprise' | 'oops' | 'bravo';

/** Compteurs et sélection personnelle pour un contenu (message ou excuse). */
export interface ExcuseReactionState {
    counts: Partial<Record<ReactionId, number>>;
    mine: ReactionId | null;
}
