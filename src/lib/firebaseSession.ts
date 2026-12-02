import {onAuthStateChanged, signInWithCustomToken, signOut} from 'firebase/auth';
import {goOffline, goOnline} from 'firebase/database';
import {api} from './api';
import {auth, db, firebaseConfigError} from './firebase';

export type FirebaseSessionStatus = 'disabled' | 'idle' | 'loading' | 'ready' | 'error';

export interface FirebaseSessionSnapshot {
    status: FirebaseSessionStatus;
    uid: string | null;
    validUntilMs: number | null;
    error: string | null;
}

interface FirebaseTokenPayload {
    custom_token: string;
    uid: string;
    valid_until_ms: number;
}

let snapshot: FirebaseSessionSnapshot = {
    status: auth ? 'idle' : 'disabled',
    uid: null,
    validUntilMs: null,
    error: firebaseConfigError,
};
const listeners = new Set<() => void>();
let generation = 0;
let inflight: {uid: string; generation: number; promise: Promise<boolean>} | null = null;
let authWired = false;

// Les mutations Auth (signIn/signOut) sont sérialisées. Le bridge réseau reste
// hors de cette chaîne : un bridge lent ne bloque pas un logout.
let authMutationChain: Promise<unknown> = Promise.resolve();

function enqueueAuthMutation<T>(task: () => Promise<T>): Promise<T> {
    const run = authMutationChain.then(task, task);
    authMutationChain = run.then(() => undefined, () => undefined);
    return run;
}

function emit(next: FirebaseSessionSnapshot) {
    snapshot = next;
    for (const listener of listeners) listener();
}

export function getFirebaseSessionSnapshot(): FirebaseSessionSnapshot {
    return snapshot;
}

export function subscribeFirebaseSession(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function wireAuthState() {
    if (!auth || authWired) return;
    authWired = true;
    onAuthStateChanged(auth, (user) => {
        if (!user) {
            // Un listener null pendant loading ne doit jamais laisser un faux
            // état prêt ; l'ensure en cours republiera ready s'il aboutit.
            if (snapshot.status === 'ready' || snapshot.status === 'loading') {
                emit({
                    status: auth ? 'idle' : 'disabled',
                    uid: null,
                    validUntilMs: null,
                    error: null,
                });
            }
            return;
        }
        if (snapshot.status === 'ready' && snapshot.uid && snapshot.uid !== user.uid) {
            void resetFirebaseSession();
        }
    });
}

wireAuthState();

export async function resetFirebaseSession(): Promise<void> {
    generation += 1;
    inflight = null;
    emit({
        status: auth ? 'idle' : 'disabled',
        uid: null,
        validUntilMs: null,
        error: null,
    });
    if (db) {
        try {
            goOffline(db);
        } catch {
            // Le client peut déjà être hors ligne.
        }
    }
    try {
        await enqueueAuthMutation(async () => {
            if (auth?.currentUser) await signOut(auth);
        });
    } catch {
        // Une session déjà fermée ne doit pas bloquer le logout SQL.
    }
}

/** Ferme immédiatement l'UI quand la lease est dépassée sans faux état prêt. */
export function expireFirebaseSession(uid: string | null): void {
    if (snapshot.status !== 'ready' || !uid || snapshot.uid !== uid) return;
    generation += 1;
    inflight = null;
    emit({status: 'error', uid: null, validUntilMs: null, error: 'Session chat expirée.'});
    if (db) {
        try {
            goOffline(db);
        } catch {
            // Déjà hors ligne.
        }
    }
}

export async function ensureFirebaseSession(
    profileId: string | number,
    options: {force?: boolean} = {},
): Promise<boolean> {
    if (!auth || !db) {
        emit({
            status: auth ? 'error' : 'disabled',
            uid: null,
            validUntilMs: null,
            error: firebaseConfigError ?? 'Firebase indisponible.',
        });
        return false;
    }

    const authClient = auth;
    const dbClient = db;
    const uid = String(profileId);
    if (!/^\d+$/.test(uid)) {
        emit({status: 'error', uid: null, validUntilMs: null, error: 'Identité SQL invalide.'});
        return false;
    }

    if (inflight && inflight.uid === uid) return inflight.promise;
    if (inflight && inflight.uid !== uid) {
        generation += 1;
        inflight = null;
    }

    if (!options.force && snapshot.status === 'ready' && snapshot.uid === uid && authClient.currentUser?.uid === uid) {
        return true;
    }

    const myGeneration = ++generation;
    const promise = (async (): Promise<boolean> => {
        const keepReady = options.force && snapshot.status === 'ready' && snapshot.uid === uid;
        if (!keepReady) {
            emit({status: 'loading', uid: null, validUntilMs: null, error: null});
        }

        try {
            goOnline(dbClient);
            const response = await api.post<FirebaseTokenPayload>('/auth/firebase-token');
            if (myGeneration !== generation) return false;

            const payload = response.data;
            if (!payload?.custom_token || String(payload.uid) !== uid
                || typeof payload.valid_until_ms !== 'number'
                || !Number.isFinite(payload.valid_until_ms)
                || payload.valid_until_ms <= Date.now()) {
                throw new Error('Réponse Firebase identity invalide ou lease expirée.');
            }

            const authReady = await enqueueAuthMutation(async (): Promise<boolean> => {
                if (myGeneration !== generation) return false;

                if (authClient.currentUser && authClient.currentUser.uid !== uid) {
                    await signOut(authClient);
                    if (myGeneration !== generation) return false;
                }

                if (!authClient.currentUser || authClient.currentUser.uid !== uid) {
                    const credential = await signInWithCustomToken(authClient, payload.custom_token);
                    if (myGeneration !== generation) {
                        // Ne jamais déconnecter une session d'une génération
                        // plus récente ; reset/ensure suivants nettoient.
                        return false;
                    }
                    if (credential.user.uid !== uid) {
                        await signOut(authClient);
                        return false;
                    }
                }

                return authClient.currentUser?.uid === uid;
            });

            if (!authReady || myGeneration !== generation || authClient.currentUser?.uid !== uid) {
                return false;
            }
            if (payload.valid_until_ms <= Date.now()) {
                throw new Error('Lease expirée avant publication.');
            }

            emit({
                status: 'ready',
                uid,
                validUntilMs: payload.valid_until_ms,
                error: null,
            });
            return true;
        } catch {
            if (myGeneration === generation) {
                emit({
                    status: 'error',
                    uid: null,
                    validUntilMs: null,
                    error: 'Session chat indisponible.',
                });
            }
            return false;
        } finally {
            if (inflight?.generation === myGeneration) inflight = null;
        }
    })();

    inflight = {uid, generation: myGeneration, promise};
    return promise;
}
