import {useCallback, useEffect, useRef, useState} from 'react';
import {runTransaction} from 'firebase/database';
import {db, messageReactionRef} from '../lib/firebase';
import {isReactionId} from '../lib/reactions';
import {toast} from '../store/useToastStore';
import {api} from '../lib/api';
import type {LegacyReactionId, ReactionId} from '../types/reactions';

interface MessageReactionsArgs {
    squadId?: string;
    beerCallId?: string;
    currentUserId?: string | number | null;
    authUid?: string | null;
    sessionReady?: boolean;
}

const TRANSACTION_WARNING_MS = 12_000;
const NOTIFY_ATTEMPT_TIMEOUT_MS = 4_000;
const NOTIFY_TOTAL_BUDGET_MS = 12_000;
const NOTIFY_DELAYS_MS = [800, 1_600];

/**
 * Transactions réellement en cours, partagées par tous les montages du hook :
 * une clé `uid|squad|apéro|message` ne peut pas lancer un second toggle tant
 * que la promesse Firebase n'est pas réglée, même après navigation/remontage.
 */
const inflightTransactions = new Map<string, Promise<boolean>>();
const inflightListeners = new Set<() => void>();

function notifyInflight() {
    for (const listener of inflightListeners) listener();
}

function transactionKey(scopeKey: string, messageId: string): string {
    return `${scopeKey}|${messageId}`;
}

const sleepCancellable = (ms: number, isCurrent: () => boolean): Promise<void> => (
    new Promise((resolve) => {
        const started = Date.now();
        const tick = () => {
            if (!isCurrent() || Date.now() - started >= ms) {
                resolve();
                return;
            }
            setTimeout(tick, 100);
        };
        setTimeout(tick, 100);
    })
);

const postWithBudget = async (
    path: string,
    reaction: string,
    timeoutMs: number,
    controllers: Set<AbortController>,
): Promise<void> => {
    const controller = new AbortController();
    controllers.add(controller);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const post = api.post(path, {reaction_id: reaction}, {
        timeout: timeoutMs,
        signal: controller.signal,
    });
    // La course peut se terminer avant la promesse : on observe son rejet.
    void post.catch(() => undefined);
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
            controller.abort();
            reject(new Error('notify-timeout'));
        }, timeoutMs);
    });
    try {
        await Promise.race([post, timeout]);
    } finally {
        if (timer !== null) clearTimeout(timer);
        controllers.delete(controller);
    }
};

/**
 * POST de notification borné : budget total dur, tentative plafonnée au restant,
 * abort réel de la requête HTTP et jamais de rejeu du toggle. Le refresh de
 * l'intercepteur peut continuer, mais le replay hérite du signal annulé et
 * n'émet aucune requête supplémentaire.
 */
async function notifyReaction(
    path: string,
    reaction: string,
    isCurrent: () => boolean,
    controllers: Set<AbortController>,
): Promise<void> {
    const deadline = Date.now() + NOTIFY_TOTAL_BUDGET_MS;
    for (let attempt = 0; attempt < NOTIFY_DELAYS_MS.length + 1; attempt += 1) {
        if (!isCurrent()) return;
        const remaining = deadline - Date.now();
        if (remaining <= 0) return;
        const attemptBudget = Math.min(NOTIFY_ATTEMPT_TIMEOUT_MS, remaining);
        try {
            await postWithBudget(path, reaction, attemptBudget, controllers);
            return;
        } catch (error) {
            const status = (error as {response?: {status?: number}})?.response?.status;
            if (status && status >= 400 && status < 500) return;
        }
        if (!isCurrent()) return;
        const remainingAfter = deadline - Date.now();
        const delay = Math.min(NOTIFY_DELAYS_MS[attempt] ?? 0, Math.max(0, remainingAfter));
        if (delay > 0) await sleepCancellable(delay, isCurrent);
    }
}

export function useMessageReactions({
    squadId,
    beerCallId,
    currentUserId,
    authUid = null,
    sessionReady = false,
}: MessageReactionsArgs) {
    const available = Boolean(db);
    const userId = currentUserId !== null && currentUserId !== undefined ? String(currentUserId) : '';
    const canReact = available
        && sessionReady
        && Boolean(authUid)
        && authUid === userId
        && Boolean(squadId)
        && /^\d+$/.test(userId);
    const scopeKey = `${authUid ?? ''}|${squadId ?? ''}|${beerCallId ?? ''}`;
    const mountedRef = useRef(true);
    const scopeRef = useRef(scopeKey);
    scopeRef.current = scopeKey;
    const notifyControllers = useRef<Set<AbortController>>(new Set());

    useEffect(() => () => {
        notifyControllers.current.forEach((controller) => controller.abort());
        notifyControllers.current.clear();
    }, [scopeKey]);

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

    const runUpdate = useCallback(async (
        messageId: string,
        update: (current: unknown) => unknown,
    ): Promise<boolean> => {
        if (!canReact || !squadId || !messageId) return false;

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
                const target = messageReactionRef(squadId, messageId, userId, beerCallId);
                let previousValue: unknown;
                const result = await runTransaction(target, (current) => {
                    previousValue = current;
                    return update(current);
                });
                if (!result.committed) {
                    if (mountedRef.current && scopeRef.current === scopeKey) {
                        toast.error('Réaction impossible', 'Ce message n’existe plus.');
                    }
                    return false;
                }
                const committed = result.snapshot.val();
                const reaction = typeof committed === 'string' ? committed : null;
                if (reaction && reaction !== previousValue) {
                    const base = beerCallId
                        ? `/squads/${squadId}/beer-calls/${encodeURIComponent(beerCallId)}/messages/${encodeURIComponent(messageId)}/reaction-notify`
                        : `/squads/${squadId}/messages/${encodeURIComponent(messageId)}/reaction-notify`;
                    void notifyReaction(
                        base,
                        reaction,
                        () => mountedRef.current && scopeRef.current === scopeKey,
                        notifyControllers.current,
                    );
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

    const setReaction = useCallback(async (messageId: string, reaction: ReactionId): Promise<boolean> => {
        if (!isReactionId(reaction)) return false;
        return runUpdate(messageId, (current) => current === reaction ? null : reaction);
    }, [runUpdate]);

    const clearLegacyReaction = useCallback(async (
        messageId: string,
        legacy: LegacyReactionId,
    ): Promise<boolean> => {
        // Retrait uniquement si la clé personnelle contient encore cet ancien ID.
        return runUpdate(messageId, (current) => current === legacy ? null : current);
    }, [runUpdate]);

    const isPending = useCallback((messageId: string) => {
        return pendingKeys.has(transactionKey(scopeKey, messageId));
    }, [pendingKeys, scopeKey]);

    return {setReaction, clearLegacyReaction, isPending, available: canReact};
}
