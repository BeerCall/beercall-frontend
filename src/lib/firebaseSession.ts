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
            if (snapshot.status === 'ready') {
                emit({status: 'idle', uid: null, validUntilMs: null, error: null});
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
    if (auth?.currentUser) {
        try {
            await signOut(auth);
        } catch {
            // Une session déjà fermée ne doit pas bloquer le logout SQL.
        }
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

    if (!options.force && snapshot.status === 'ready' && snapshot.uid === uid && auth.currentUser?.uid === uid) {
        return true;
    }

    const myGeneration = ++generation;
    const promise = (async (): Promise<boolean> => {
        const keepReady = options.force && snapshot.status === 'ready' && snapshot.uid === uid;
        if (!keepReady) {
            emit({status: 'loading', uid: null, validUntilMs: null, error: null});
        }

        try {
            if (auth.currentUser && auth.currentUser.uid !== uid) {
                await signOut(auth);
            }
            goOnline(db);
            const response = await api.post<FirebaseTokenPayload>('/auth/firebase-token');
            if (myGeneration !== generation) return false;

            const payload = response.data;
            if (!payload?.custom_token || String(payload.uid) !== uid
                || typeof payload.valid_until_ms !== 'number') {
                throw new Error('Réponse Firebase identity invalide.');
            }

            if (!auth.currentUser || auth.currentUser.uid !== uid) {
                const credential = await signInWithCustomToken(auth, payload.custom_token);
                if (myGeneration !== generation) {
                    if (auth.currentUser?.uid === credential.user.uid) await signOut(auth);
                    return false;
                }
                if (credential.user.uid !== uid) {
                    await signOut(auth);
                    throw new Error('UID Firebase incohérent.');
                }
            }

            if (myGeneration !== generation) return false;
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
