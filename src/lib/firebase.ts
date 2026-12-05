import {initializeApp} from 'firebase/app';
import {connectAuthEmulator, initializeAuth, inMemoryPersistence, type Auth} from 'firebase/auth';
import {getDatabase, ref} from 'firebase/database';
import {getMessaging, isSupported} from 'firebase/messaging';
import {connectLocalDatabaseTls} from './firebaseLocalTransport';

export const LOCAL_FIREBASE_PROJECT_ID = 'demo-beercall-local';
const LOCAL_AUTH_PORT = '9099';
const LOCAL_RTDB_PORT = '9443';

// Récupère ces valeurs dans Console Firebase > Paramètres > Général > Tes applications (Web)
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
};

const emulatorsRequested = import.meta.env.VITE_FIREBASE_EMULATORS === 'true';
const allowedLocalHosts = (import.meta.env.VITE_FIREBASE_LOCAL_ALLOWED_HOSTS || '192.168.1.30')
    .split(',')
    .map((value: string) => value.trim())
    .filter(Boolean);

function isLoopbackHost(hostname: string): boolean {
    return hostname === 'localhost'
        || hostname === '127.0.0.1'
        || hostname === '::1'
        || hostname === '[::1]';
}

const pageHost = typeof window !== 'undefined' ? window.location.hostname : '';
const pageHostAllowed = isLoopbackHost(pageHost) || allowedLocalHosts.includes(pageHost);
const isLocalProject = firebaseConfig.projectId === LOCAL_FIREBASE_PROJECT_ID;

function parseLocalHttpsUrl(raw: string | undefined, expectedPort: string): URL | null {
    if (!raw) return null;
    try {
        const url = new URL(raw);
        if (url.protocol !== 'https:') return null;
        if (url.port !== expectedPort || url.pathname !== '/') return null;
        if (url.username || url.password) return null;
        if (!isLoopbackHost(url.hostname) && !allowedLocalHosts.includes(url.hostname)) return null;
        return url;
    } catch {
        return null;
    }
}

const authEmulatorUrl = parseLocalHttpsUrl(
    import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL,
    LOCAL_AUTH_PORT,
);
const databaseUrl = parseLocalHttpsUrl(firebaseConfig.databaseURL, LOCAL_RTDB_PORT);
const databaseUrlValid = Boolean(databaseUrl && databaseUrl.searchParams.get('ns') === LOCAL_FIREBASE_PROJECT_ID);

// Fail-closed : si le mode émulateur est demandé mais que le projet, l'hôte ou
// les URLs TLS ne correspondent pas exactement, aucun fallback production.
export const firebaseConfigError: string | null = emulatorsRequested
    ? (!isLocalProject || !pageHostAllowed || !authEmulatorUrl || !databaseUrlValid
        ? 'Configuration Firebase locale incohérente (projet démo, hôte/URL TLS ou namespace).'
        : null)
    : (isLocalProject ? 'Projet Firebase démo refusé hors mode émulateur explicite.' : null);

const appConfigValid = Boolean(
    firebaseConfig.apiKey
    && firebaseConfig.projectId
    && firebaseConfig.appId
    && !firebaseConfigError,
);
const app = appConfigValid ? initializeApp(firebaseConfig) : null;

// Auth en mémoire uniquement : aucun compte Firebase ne persiste entre sessions.
export const auth: Auth | null = app && typeof window !== 'undefined'
    ? initializeAuth(app, {persistence: inMemoryPersistence})
    : null;

if (auth && emulatorsRequested && !firebaseConfigError && authEmulatorUrl) {
    connectAuthEmulator(auth, `${authEmulatorUrl.origin}/`, {disableWarnings: true});
}

// FCM reste désactivé dans le mode émulateur local.
export const messaging = !emulatorsRequested && app && firebaseConfig.messagingSenderId
    && typeof window !== 'undefined'
    && typeof Notification !== 'undefined' && 'serviceWorker' in navigator
    ? isSupported().then(supported => supported ? getMessaging(app) : null).catch(() => null)
    : null;

// RTDB local : URL HTTPS dédiée derrière Nginx (wss). On n'utilise surtout pas
// connectDatabaseEmulator, qui force `ws://` et casse la PWA HTTPS.
export const db = (() => {
    if (!app || !firebaseConfig.databaseURL || typeof window === 'undefined') return null;
    try {
        const database = getDatabase(app, firebaseConfig.databaseURL);
        if (emulatorsRequested) {
            if (!databaseUrl || firebaseConfigError) return null;
            connectLocalDatabaseTls(database, databaseUrl);
        }
        return database;
    } catch {
        // A changed SDK or local configuration must not break REST or silently
        // fall back to Firebase production.
        return null;
    }
})();

// Référence de la collection de messages d'un squad
// Chemin : squads/{squadId}/messages
export const squadChatRef = (squadId: string) => {
    if (!db) throw new Error('Le chat est indisponible : Firebase n’est pas configuré.');
    return ref(db, `squads/${squadId}/messages`);
};

// Référence de la collection de messages dédiée à un apéro
// Chemin : squads/{squadId}/beer-calls/{beerCallId}/messages
export const beerCallChatRef = (squadId: string, beerCallId: string) => {
    if (!db) throw new Error('Le chat est indisponible : Firebase n’est pas configuré.');
    return ref(db, `squads/${squadId}/beer-calls/${beerCallId}/messages`);
};

// Une clé Firebase ne peut pas contenir ces caractères. Les identifiants
// proviennent de la base et du profil, mais on refuse toute valeur anormale
// avant de construire un chemin d'écriture.
const safeSegment = (value: string): string => {
    const forbidden = ['.', '#', '$', '[', ']', '/'];
    if (!value || forbidden.some((char) => value.includes(char))) {
        throw new Error('Identifiant Firebase invalide.');
    }
    return value;
};

// Réaction personnelle sous un message : le client ne réécrit jamais le parent,
// la règle `.write` vérifie l'existence du message et `$uid === auth.uid`.
export const messageReactionRef = (
    squadId: string,
    messageId: string,
    userId: string,
    beerCallId?: string,
) => {
    if (!db) throw new Error('Le chat est indisponible : Firebase n’est pas configuré.');
    const base = beerCallId
        ? `squads/${safeSegment(squadId)}/beer-calls/${safeSegment(beerCallId)}/messages`
        : `squads/${safeSegment(squadId)}/messages`;
    return ref(db, `${base}/${safeSegment(messageId)}/reactions/${safeSegment(userId)}`);
};
