import {useCallback, useRef, useState} from 'react';
import {runTransaction} from 'firebase/database';
import {chatMessageRef, db} from '../lib/firebase';
import {isReactionId} from '../lib/reactions';
import {toast} from '../store/useToastStore';
import type {ReactionId} from '../types/reactions';

interface MessageReactionsArgs {
    squadId?: string;
    beerCallId?: string;
    currentUserId?: string | number | null;
}

const TRANSACTION_TIMEOUT_MS = 12_000;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('transaction-timeout')), timeoutMs);
        promise.then(
            (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            (error: unknown) => {
                clearTimeout(timer);
                reject(error);
            },
        );
    });
}

/**
 * Toggle transactionnel de la réaction personnelle sous un message existant.
 * La décision « même = retire / autre = remplace » est prise sur la valeur
 * autoritaire du message, jamais sur le `mine` affiché par l'interface.
 * Si le message a été supprimé, la transaction est abandonnée : aucune clé
 * `reactions` n'est recréée. Les règles Firebase restent seules garantes de
 * l'identité et de l'autorisation côté serveur.
 */
export function useMessageReactions({squadId, beerCallId, currentUserId}: MessageReactionsArgs) {
    const available = Boolean(db);
    const userId = currentUserId !== null && currentUserId !== undefined ? String(currentUserId) : '';
    const canReact = available && Boolean(squadId) && /^\d+$/.test(userId);
    const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set<string>());
    const pendingRef = useRef<Set<string>>(new Set<string>());

    const setReaction = useCallback(async (messageId: string, reaction: ReactionId): Promise<boolean> => {
        if (!canReact || !squadId || !messageId) return false;
        if (!isReactionId(reaction)) return false;
        if (pendingRef.current.has(messageId)) return false;

        pendingRef.current.add(messageId);
        setPendingIds(new Set(pendingRef.current));
        try {
            const target = chatMessageRef(squadId, messageId, beerCallId);
            const result = await withTimeout(
                runTransaction(target, (current: unknown) => {
                    // Message absent : abandon explicite, sans créer de chemin.
                    if (!isRecord(current)) return undefined;
                    const currentReactions = isRecord(current.reactions) ? current.reactions : {};
                    const nextReactions: Record<string, unknown> = {...currentReactions};
                    if (nextReactions[userId] === reaction) {
                        delete nextReactions[userId];
                    } else {
                        nextReactions[userId] = reaction;
                    }
                    return {...current, reactions: nextReactions};
                }),
                TRANSACTION_TIMEOUT_MS,
            );
            if (!result.committed) {
                toast.error('Réaction impossible', 'Ce message n’existe plus.');
                return false;
            }
            return true;
        } catch (error) {
            const timedOut = error instanceof Error && error.message === 'transaction-timeout';
            console.error('❌ Réaction chat impossible:', error);
            if (timedOut) {
                toast.error('Réaction en attente', 'Délai dépassé : vérifie l’état de ta réaction.');
            } else {
                toast.error('Réaction impossible', 'Le chat Firebase est indisponible ou non autorisé.');
            }
            return false;
        } finally {
            pendingRef.current.delete(messageId);
            setPendingIds(new Set(pendingRef.current));
        }
    }, [beerCallId, canReact, squadId, userId]);

    const isPending = useCallback((messageId: string) => pendingIds.has(messageId), [pendingIds]);

    return {setReaction, isPending, available: canReact};
}
