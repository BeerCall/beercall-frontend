import {useCallback} from 'react';
import {remove, set} from 'firebase/database';
import {db, messageReactionRef} from '../lib/firebase';
import {isReactionId} from '../lib/reactions';
import {toast} from '../store/useToastStore';
import type {ReactionId} from '../types/reactions';

interface MessageReactionsArgs {
    squadId?: string;
    beerCallId?: string;
    currentUserId?: string | number | null;
}

/**
 * Écrit la réaction personnelle sous un message du chat existant.
 * Une seule clé par utilisateur : `set` remplace, `remove` retire.
 * L'identité est celle du profil courant, jamais une valeur arbitraire d'URL.
 */
export function useMessageReactions({squadId, beerCallId, currentUserId}: MessageReactionsArgs) {
    const available = Boolean(db);
    const userId = currentUserId !== null && currentUserId !== undefined ? String(currentUserId) : '';
    const canReact = available && Boolean(squadId) && /^\d+$/.test(userId);

    const setReaction = useCallback(async (messageId: string, reaction: ReactionId | null): Promise<boolean> => {
        if (!canReact || !squadId || !messageId) return false;
        if (reaction !== null && !isReactionId(reaction)) return false;
        try {
            const target = messageReactionRef(squadId, messageId, userId, beerCallId);
            if (reaction === null) {
                await remove(target);
            } else {
                await set(target, reaction);
            }
            return true;
        } catch (error) {
            console.error('❌ Réaction chat impossible:', error);
            toast.error('Réaction impossible', 'Le chat Firebase est indisponible ou non autorisé.');
            return false;
        }
    }, [beerCallId, canReact, squadId, userId]);

    return {setReaction, available: canReact};
}
