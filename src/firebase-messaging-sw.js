// 1. Importation de l'outil de cache de Workbox (fourni par vite-plugin-pwa)
import {precacheAndRoute} from 'workbox-precaching';

// NOUVEAU : Imports ES Modules pour Firebase (spécifique au Service Worker)
import { initializeApp } from 'firebase/app';
import { getMessaging } from 'firebase/messaging/sw';

// 2. On exécute la mise en cache de tes fichiers compilés
precacheAndRoute(self.__WB_MANIFEST || []);

// 3. Mise à jour sûre : plus de `skipWaiting()`.
// Un nouveau service worker s'installe et attend que toutes les pages soient
// fermées avant de s'activer. Sans cela, son activation supprime les anciens
// chunks hachés pendant qu'une page ouverte peut encore les demander : c'est
// exactement le scénario d'écran blanc après rebuild.
// `clients.claim()` reste sans danger : il ne s'applique qu'après activation,
// donc quand plus aucune ancienne page ne tourne.
self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

// Le bandeau « Nouvelle version disponible » demande explicitement l'activation.
self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        event.waitUntil(self.skipWaiting());
    }
});

// Ouverture ciblée des notifications de réaction et de message de chat.
// Firebase messaging enveloppe le payload : notification.data = { FCM_MSG: payload }.
// Ce handler est enregistré AVANT getMessaging() pour passer avant le listener
// par défaut du SDK ; pour un type reconnu et validé uniquement, on stoppe la
// propagation afin d'éviter une double ouverture. Tout autre cas laisse le
// comportement SDK/A et B intact.
const DIGITS = /^[0-9]+$/;
const SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;
const BEER_CALL = /^bc_[1-9][0-9]*$/;

const extractNotificationPayload = (event) => {
    const raw = (event.notification && event.notification.data) || {};
    const wrapped = raw && typeof raw === 'object' && raw.FCM_MSG ? raw.FCM_MSG : null;
    return wrapped && wrapped.data ? wrapped.data : raw;
};

const reactionTarget = (data) => {
    const squad = String(data.squad_id || '');
    const targetKind = String(data.target_kind || '');
    if (!DIGITS.test(squad)) return null;
    if (targetKind === 'chat_message') {
        const messageId = String(data.message_id || '');
        if (!SEGMENT.test(messageId)) return null;
        const beerCall = String(data.beer_call_id || '');
        if (beerCall && !BEER_CALL.test(beerCall)) return null;
        return beerCall
            ? `/squad/${squad}/beer-call/${beerCall}/chat`
            : `/squad/${squad}/chat`;
    }
    if (targetKind === 'excuse') {
        const participantId = String(data.participant_id || '');
        if (!DIGITS.test(participantId)) return null;
        const beerCall = String(data.beer_call_id || '');
        if (!BEER_CALL.test(beerCall)) return null;
        // Coordonnées minimales ; le Dashboard ouvre la Piscine de cet apéro.
        return `/squad/${squad}?world=piscine&apero=${beerCall}&participant=${participantId}`;
    }
    return null;
};

const chatMessageTarget = (data) => {
    const squad = String(data.squad_id || '');
    if (!DIGITS.test(squad)) return null;
    const messageId = String(data.message_id || '');
    if (!SEGMENT.test(messageId)) return null;
    const beerCall = String(data.beer_call_id || '');
    if (beerCall && !BEER_CALL.test(beerCall)) return null;
    return beerCall
        ? `/squad/${squad}/beer-call/${beerCall}/chat`
        : `/squad/${squad}/chat`;
};

self.addEventListener('notificationclick', (event) => {
    const data = extractNotificationPayload(event);
    if (!data) return;

    let target = null;
    if (data.type === 'reaction') {
        target = reactionTarget(data);
    } else if (data.type === 'chat_message') {
        target = chatMessageTarget(data);
    }
    if (!target) return;

    event.stopImmediatePropagation();
    event.notification.close();
    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
        for (const client of windows) {
            if ('navigate' in client) {
                try { await client.navigate(target); } catch { /* ignore */ }
            }
            if ('focus' in client) return client.focus();
        }
        return self.clients.openWindow(target);
    })());
});

// 4. Même configuration optionnelle que l'application, injectée au build.
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID
};

// Initialisation moderne de l'app et du messaging
if (firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId && firebaseConfig.messagingSenderId) {
    const app = initializeApp(firebaseConfig);
    getMessaging(app);
}
