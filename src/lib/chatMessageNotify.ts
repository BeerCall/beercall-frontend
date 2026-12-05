import {api} from './api';

const ATTEMPT_TIMEOUT_MS = 4_000;
const TOTAL_BUDGET_MS = 8_000;
const RETRY_DELAYS_MS = [800];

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
    timeoutMs: number,
    controllers: Set<AbortController>,
): Promise<void> => {
    const controller = new AbortController();
    controllers.add(controller);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const post = api.post(path, undefined, {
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
 * POST best-effort de notification d'un nouveau message.
 *
 * Budget total dur (deux tentatives au maximum), abandon réel de la requête,
 * arrêt immédiat sur 4xx et abandon au changement de conversation/démontage.
 * Aucune erreur n'est jamais remontée à l'UI et le message RTDB n'est jamais
 * rejoué : seule la notification peut manquer.
 */
export async function notifyChatMessage(
    path: string,
    isCurrent: () => boolean,
    controllers: Set<AbortController>,
): Promise<void> {
    const deadline = Date.now() + TOTAL_BUDGET_MS;
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
        if (!isCurrent()) return;
        const remaining = deadline - Date.now();
        if (remaining <= 0) return;
        const attemptBudget = Math.min(ATTEMPT_TIMEOUT_MS, remaining);
        try {
            await postWithBudget(path, attemptBudget, controllers);
            return;
        } catch (error) {
            const status = (error as {response?: {status?: number}})?.response?.status;
            if (status && status >= 400 && status < 500) return;
        }
        if (!isCurrent()) return;
        const delay = Math.min(
            RETRY_DELAYS_MS[attempt] ?? 0,
            Math.max(0, deadline - Date.now()),
        );
        if (delay > 0) await sleepCancellable(delay, isCurrent);
    }
}
