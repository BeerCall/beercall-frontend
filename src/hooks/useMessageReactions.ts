import {useCallback, useEffect, useRef, useState} from 'react';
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

const TRANSACTION_WARNING_MS = 12_000;

/**
 * Transactions réellement en cours, partagées par tous les montages du hook :
 * une clé `squad|apéro|message` ne peut pas lancer un second toggle tant que
 * la promesse Firebase n'est pas réglée, même après navigation ou remontage.
 */
const inflightTransactions = new Map<string, Promise<boolean>>();
const inflightListeners = new Set<() => void>();

function notifyInflight() {
    for (const listener of inflightListeners) listener();
}

function transactionKey(scopeKey: string, messageId: string): string {
    return `${scopeKey}|${messageId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Toggle transactionnel de la réaction personnelle sous un message existant.
 * La décision « même = retire / autre = remplace » est prise sur la valeur
 * autoritaire du message, jamais sur le `mine` affiché par l'interface.
 * Un avertissement à 12 s signale l'état incertain mais ne libère pas le
 * verrou : le pending reste tenu jusqu'au règlement réel de la transaction.
 * Les règles Firebase restent seules garantes de l'identité et des droits
 * d'écriture sur le nœud parent.
 */
export function useMessageReactions({squadId, beerCallId, currentUserId}: MessageReactionsArgs) {
    const available = Boolean(db);
    const userId = currentUserId !== null && currentUserId !== undefined ? String(currentUserId) : '';
    const canReact = available && Boolean(squadId) && /^\d+$/.test(userId);
    const scopeKey = `${squadId ?? ''}|${beerCallId ?? ''}`;
    const mountedRef = useRef(true);
    const scopeRef = useRef(scopeKey);
    scopeRef.current = scopeKey;
    const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(
        () => new Set(inflightTransactions.keys()),
    );

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        const listener = () => setPendingKeys(new Set(inflightTransactions.keys()));
        inflightListeners.add(listener);
        return () => {
            inflightListeners.delete(listener);
        };
    }, []);

    const setReaction = useCallback(async (messageId: string, reaction: ReactionId): Promise<boolean> => {
        if (!canReact || !squadId || !messageId) return false;
        if (!isReactionId(reaction)) return false;

        const key = transactionKey(scopeKey, messageId);
        if (inflightTransactions.has(key)) return false;

        const transaction = (async (): Promise<boolean> => {
            let warningTimer: ReturnType<typeof setTimeout> | null = null;
            warningTimer = setTimeout(() => {
                if (!mountedRef.current || scopeRef.current !== scopeKey) return;
                toast.error(
                    'Réaction en attente',
                    'Délai dépassé : l’état est incertain et la transaction continue. Ne relance pas, vérifie ta réaction.',
                );
            }, TRANSACTION_WARNING_MS);

            try {
                const target = chatMessageRef(squadId, messageId, beerCallId);
                const result = await runTransaction(target, (current: unknown) => {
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
                });
                if (!result.committed) {
                    if (mountedRef.current && scopeRef.current === scopeKey) {
                        toast.error('Réaction impossible', 'Ce message n’existe plus.');
                    }
                    return false;
                }
                return true;
            } catch (error) {
                console.error('❌ Réaction chat impossible:', error);
                if (mountedRef.current && scopeRef.current === scopeKey) {
                    toast.error('Réaction impossible', 'Le chat Firebase est indisponible ou non autorisé.');
                }
                return false;
            } finally {
                if (warningTimer !== null) clearTimeout(warningTimer);
            }
        })();

        inflightTransactions.set(key, transaction);
        notifyInflight();
        try {
            return await transaction;
        } finally {
            inflightTransactions.delete(key);
            notifyInflight();
        }
    }, [beerCallId, canReact, scopeKey, squadId, userId]);

    const isPending = useCallback((messageId: string) => {
        return pendingKeys.has(transactionKey(scopeKey, messageId));
    }, [pendingKeys, scopeKey]);

    return {setReaction, isPending, available: canReact};
}
