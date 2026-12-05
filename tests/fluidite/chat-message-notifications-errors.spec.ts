import {test, expect} from './base';
import * as notifications from './notificationFixtures';
import * as chat from './chatMessageFixtures';
import * as fixtures from './reactionFixtures';

const ACTOR = 'FluiditeDemo';
const AUTHOR = 'FluiditeUser_2';
const SQUAD_ID = chat.SQUAD_ID;

function token(label: string, suffix: number | string): string {
    return `e2e-notification-chat-${label}-${Date.now().toString(36)}-${suffix}`;
}

test('D4 - auteur, membre, apero et identifiants refuses sans effet', async ({request}) => {
    test.setTimeout(150_000);
    const authorSession = await notifications.accessToken(request, AUTHOR);
    const actorSession = await notifications.accessToken(request, ACTOR);
    const outsiderSession = await notifications.accessToken(request, 'FluiditeOutsider');
    const authorId = fixtures.userId(AUTHOR);
    const messageId = `e2e-d4-${Date.now().toString(36)}`;
    const ref = chat.chatScopeRef(SQUAD_ID, messageId);
    const foreignAperoId = chat.createAperoInSquad(
        chat.otherSquadId(SQUAD_ID), AUTHOR, `E2E D4 foreign ${Date.now().toString(36)}`,
    );
    try {
        await fixtures.seedChatMessage(SQUAD_ID, messageId, {
            authorId, authorUsername: AUTHOR, text: 'D4 refus',
        });

        // Auteur RTDB different de l'utilisateur du JWT.
        const wrongAuthor = await chat.postMessageNotify(request, actorSession, SQUAD_ID, messageId);
        expect(wrongAuthor.status()).toBe(202);
        expect((await wrongAuthor.json() as {status: string}).status).toBe('ignored');

        // Utilisateur hors squad.
        const outsider = await chat.postMessageNotify(request, outsiderSession, SQUAD_ID, messageId);
        expect(outsider.status()).toBe(403);

        // Apero rattache a une autre squad.
        const foreign = await chat.postBeerCallMessageNotify(
            request, authorSession, SQUAD_ID, `bc_${foreignAperoId}`, messageId,
        );
        expect(foreign.status()).toBe(404);

        // Identifiants invalides.
        const badMessage = await chat.postMessageNotify(
            request, authorSession, SQUAD_ID, 'bad.id',
        );
        expect(badMessage.status()).toBe(422);
        const tooLong = await chat.postMessageNotify(
            request, authorSession, SQUAD_ID, 'm'.repeat(65),
        );
        expect(tooLong.status()).toBe(422);
        const badBeerCall = await chat.postBeerCallMessageNotify(
            request, authorSession, SQUAD_ID, 'bad', messageId,
        );
        expect(badBeerCall.status()).toBe(422);

        // Aucun refus ne produit d'evenement ni de reservation.
        expect(chat.messageNotificationEvents(ref)).toHaveLength(0);
        expect(chat.messageLedgerCount(ref)).toBe(0);
    } finally {
        await fixtures.clearChatMessage(SQUAD_ID, messageId);
        chat.cleanupMessageNotifications([ref]);
        notifications.cleanupDiscussionFixtures([foreignAperoId], [], []);
    }
});

test('D5 - chat apero : route bc_, tag de conversation et donnees de clic', async ({request}) => {
    test.setTimeout(150_000);
    const session = await notifications.accessToken(request, AUTHOR);
    const authorId = fixtures.userId(AUTHOR);
    const recipient = chat.squadMembers(SQUAD_ID)
        .find((member) => member.username === 'FluiditeUser_5');
    if (!recipient) throw new Error('Destinataire de fixture absent');
    const pushToken = token('d5', 'recipient');
    const snapshots = notifications.snapshotUsers([recipient.username]);
    const apero = notifications.createDiscussionApero(
        `E2E D5 ${Date.now().toString(36)}`, AUTHOR,
    );
    const messageId = `e2e-d5-${Date.now().toString(36)}`;
    const ref = chat.beerCallScopeRef(SQUAD_ID, apero.aperoId, messageId);
    try {
        notifications.setPushTokens({[recipient.username]: pushToken});
        await fixtures.seedBeerCallMessage(SQUAD_ID, apero.aperoId, messageId, {
            authorId, authorUsername: AUTHOR, text: 'D5 chat apero',
        });
        const response = await chat.postBeerCallMessageNotify(
            request, session, SQUAD_ID, `bc_${apero.aperoId}`, messageId,
        );
        const body = await response.json() as {status: string};
        expect(response.status(), JSON.stringify(body)).toBe(202);
        expect(body.status, JSON.stringify(body)).toBe('queued');

        const events = chat.messageNotificationEvents(ref);
        expect(events).toHaveLength(1);
        const [event] = events;
        expect(event.payload.beer_call_id).toBe(apero.aperoId);
        const message = chat.messagePayload(event);
        expect(message.data.beer_call_id).toBe(`bc_${apero.aperoId}`);
        expect(message.data.message_id).toBe(messageId);

        const records = await chat.waitForEventTokens(event.id, [pushToken]);
        expect(records).toHaveLength(1);
        expect(records[0].tag).toBe(`chat:${SQUAD_ID}:bc_${apero.aperoId}`);
        expect(records[0].renotify).toBe(true);
        expect(records[0].message.body).toBe(`${AUTHOR} : D5 chat apero`);

        const missing = await chat.postBeerCallMessageNotify(
            request, session, SQUAD_ID, 'bc_999999', messageId,
        );
        expect(missing.status()).toBe(404);
    } finally {
        notifications.restoreUsers(snapshots);
        await fixtures.clearBeerCallMessage(SQUAD_ID, apero.aperoId, messageId);
        chat.cleanupMessageNotifications([ref]);
        notifications.cleanupDiscussionFixtures([apero.aperoId], [apero.photoPath], []);
    }
});

test('D6 - RTDB indisponible : 503 sans evenement ni reservation', async ({request}) => {
    test.setTimeout(120_000);
    const session = await notifications.accessToken(request, AUTHOR);
    const authorId = fixtures.userId(AUTHOR);
    const messageId = `e2e-d6-${Date.now().toString(36)}`;
    const ref = chat.chatScopeRef(SQUAD_ID, messageId);
    let stopped = false;
    try {
        await fixtures.seedChatMessage(SQUAD_ID, messageId, {
            authorId, authorUsername: AUTHOR, text: 'D6 indisponible',
        });
        await fixtures.stopFirebase();
        stopped = true;
        const response = await chat.postMessageNotify(request, session, SQUAD_ID, messageId);
        expect(response.status()).toBe(503);
        expect(chat.messageNotificationEvents(ref)).toHaveLength(0);
        expect(chat.messageLedgerCount(ref)).toBe(0);
    } finally {
        if (stopped) await fixtures.startFirebase();
        await fixtures.clearChatMessage(SQUAD_ID, messageId);
        chat.cleanupMessageNotifications([ref]);
    }
});

test('D7 - reaction chat inchangee via le lecteur RTDB partage', async ({request}) => {
    test.setTimeout(120_000);
    const session = await notifications.accessToken(request, ACTOR);
    const actorId = fixtures.userId(ACTOR);
    const authorId = fixtures.userId(AUTHOR);
    const pushToken = token('d7', 'author');
    const snapshots = notifications.snapshotUsers([AUTHOR]);
    const messageId = `e2e-d7-${Date.now().toString(36)}`;
    const ref = fixtures.chatTargetRef(SQUAD_ID, messageId);
    try {
        notifications.setPushTokens({[AUTHOR]: pushToken});
        await fixtures.seedChatMessage(SQUAD_ID, messageId, {
            authorId,
            authorUsername: AUTHOR,
            text: 'D7 reaction',
            reactions: {[String(actorId)]: 'tchin'},
        });
        const response = await fixtures.postChatNotify(
            request, session, SQUAD_ID, messageId, 'tchin',
        );
        expect(response.status()).toBe(202);
        expect((await response.json() as {status: string}).status).toBe('queued');

        const events = fixtures.reactionEvents('chat_message', ref);
        expect(events).toHaveLength(1);
        await notifications.waitForRecords((records) =>
            records.some((record) =>
                record.event_id === events[0].id && record.token === pushToken));
    } finally {
        notifications.restoreUsers(snapshots);
        await fixtures.clearChatMessage(SQUAD_ID, messageId);
        fixtures.cleanupReactions({
            actorIds: [actorId], chatRefs: [ref], excuseRefs: [], aperoIds: [],
        });
    }
});
