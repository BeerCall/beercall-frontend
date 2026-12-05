import {useEffect, useSyncExternalStore} from 'react';
import {
    ensureFirebaseSession,
    expireFirebaseSession,
    getFirebaseSessionSnapshot,
    subscribeFirebaseSession,
    type FirebaseSessionSnapshot,
} from '../lib/firebaseSession';

interface FirebaseSessionOptions {
    /** Renouvelle la lease toutes les 30 s, au focus, à la reconnexion et au retour d'onglet. */
    heartbeat?: boolean;
    /** Force un snapshot ACL frais à l'ouverture du chat (après join, retour, etc.). */
    refreshOnMount?: boolean;
}

export function useFirebaseSession(
    profileId: number | string | null | undefined,
    options: FirebaseSessionOptions = {},
): FirebaseSessionSnapshot {
    const snapshot = useSyncExternalStore(
        subscribeFirebaseSession,
        getFirebaseSessionSnapshot,
        getFirebaseSessionSnapshot,
    );

    useEffect(() => {
        if (profileId === null || profileId === undefined) return;
        void ensureFirebaseSession(profileId, {force: options.refreshOnMount === true});
    }, [profileId, options.refreshOnMount]);

    useEffect(() => {
        if (!options.heartbeat || profileId === null || profileId === undefined) return;
        const refresh = () => {
            if (document.visibilityState === 'hidden') return;
            void ensureFirebaseSession(profileId, {force: true});
        };
        const interval = window.setInterval(refresh, 30_000);
        window.addEventListener('online', refresh);
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearInterval(interval);
            window.removeEventListener('online', refresh);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [options.heartbeat, profileId]);

    useEffect(() => {
        if (snapshot.status !== 'ready' || snapshot.validUntilMs === null) return;
        const delay = Math.max(0, snapshot.validUntilMs - Date.now());
        const timer = window.setTimeout(() => expireFirebaseSession(snapshot.uid), delay);
        return () => window.clearTimeout(timer);
    }, [snapshot.status, snapshot.validUntilMs, snapshot.uid]);

    return snapshot;
}
