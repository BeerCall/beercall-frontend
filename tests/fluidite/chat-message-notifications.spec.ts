import {test, expect} from './base';
import * as notifications from './notificationFixtures';
import * as chat from './chatMessageFixtures';
import * as fixtures from './reactionFixtures';

const ACTOR = 'FluiditeDemo';
const AUTHOR = 'FluiditeUser_2';
const SQUAD_ID = chat.SQUAD_ID;
const EXCERPT_LIMIT = 80;

function token(label: string, suffix: number | string): string {
    return `e2e-notification-chat-${label}-${Date.now().toString(36)}-${suffix}`;
}

test('D1 - message squad : un push par membre sauf auteur, extrait tronqué et tag conversation', async ({request}) => {
    test.setTimeout(180_000);
    const session = await notifications.accessToken(request, ACTOR);
    const members = chat.squadMembers(SQUAD_ID);
    const author = members.find((member) => member.username === AUTHOR);
    if (!author) throw new Error('Auteur de fixture absent de la squad');
    const recipients = members.filter((member) => member.id !== author.id);
    expect(recipients.length).toBeGreaterThan(0);
    const tokens = new Map<number, string>(
        recipients.map((member, index) => [member.id, token('d1', index)]),
    );
    const snapshots = notifications.snapshotUsers(members.map((member) => member.username));
    const messageId = `e2e-d1-${Date.now().toString(36)}`;
    const ref = chat.chatScopeRef(SQUAD_ID, messageId);
    const text = `D1-${'x'.repeat(120)}`;
    const expectedExcerpt = `${text.slice(0, EXCERPT_LIMIT - 3)}...`;
    try {
        notifications.setPushTokens(Object.fromEntries(
            recipients.map((member) => [member.username, tokens.get(member.id)!]),
        ));
        await fixtures.seedChatMessage(SQUAD_ID, messageId, {
            authorId: author.id,
            authorUsername: author.username,
            text,
        });

        const response = await chat.postMessageNotify(request, session, SQUAD_ID, messageId);
        const body = await response.json() as {status: string};
        expect(response.status(), JSON.stringify(body)).toBe(202);
        expect(body.status, JSON.stringify(body)).toBe('queued');

        const events = chat.messageNotificationEvents(ref);
        expect(events).toHaveLength(1);
        const [event] = events;
        expect(event.payload.type).toBe('CHAT_MESSAGE');
        expect(event.payload.action).toBe('CREATE');
        expect(event.payload.actor_id).toBe(author.id);
        expect(event.payload.push_recipients).toEqual(recipients.map((member) => member.id));
        const message = chat.messagePayload(event);
        expect(message.title).toBe('💬 Nouveau message');
        expect(message.body).toBe(`${author.username} : ${expectedExcerpt}`);
        expect(message.body.length).toBeLessThan(text.length);
        expect(message.data.type).toBe('chat_message');
        expect(message.data.squad_id).toBe(String(SQUAD_ID));
        expect(message.data.message_id).toBe(messageId);
        expect(message.data.author_id).toBe(String(author.id));
        expect(message.data.beer_call_id).toBeUndefined();

        const records = await chat.waitForEventTokens(
            event.id,
            recipients.map((member) => tokens.get(member.id)!),
        );
        expect(new Set(records.map((record) => record.token))).toEqual(
            new Set(recipients.map((member) => tokens.get(member.id)!)),
        );
        expect(records.every((record) => record.tag === `chat:${SQUAD_ID}`)).toBe(true);
        expect(records.every((record) => record.renotify === true)).toBe(true);
        expect(records.every((record) => record.message.body === message.body)).toBe(true);
    } finally {
        notifications.restoreUsers(snapshots);
        await fixtures.clearChatMessage(SQUAD_ID, messageId);
        chat.cleanupMessageNotifications([ref]);
    }
});

test('D2 - deux messages meme conversation : meme tag et renotify', async ({request}) => {
    test.setTimeout(120_000);
    const session = await notifications.accessToken(request, ACTOR);
    const authorId = fixtures.userId(AUTHOR);
    const recipient = chat.squadMembers(SQUAD_ID)
        .find((member) => member.username === 'FluiditeUser_3');
    if (!recipient) throw new Error('Destinataire de fixture absent');
    const pushToken = token('d2', 'recipient');
    const snapshots = notifications.snapshotUsers([recipient.username]);
    const firstId = `e2e-d2-a-${Date.now().toString(36)}`;
    const secondId = `e2e-d2-b-${Date.now().toString(36)}`;
    const firstRef = chat.chatScopeRef(SQUAD_ID, firstId);
    const secondRef = chat.chatScopeRef(SQUAD_ID, secondId);
    try {
        notifications.setPushTokens({[recipient.username]: pushToken});
        await fixtures.seedChatMessage(SQUAD_ID, firstId, {
            authorId, authorUsername: AUTHOR, text: 'D2 premier',
        });
        await fixtures.seedChatMessage(SQUAD_ID, secondId, {
            authorId, authorUsername: AUTHOR, text: 'D2 second',
        });
        for (const messageId of [firstId, secondId]) {
            const response = await chat.postMessageNotify(request, session, SQUAD_ID, messageId);
            expect(response.status()).toBe(202);
            expect((await response.json() as {status: string}).status).toBe('queued');
        }

        const [firstEvent] = chat.messageNotificationEvents(firstRef);
        const [secondEvent] = chat.messageNotificationEvents(secondRef);
        expect(firstEvent).toBeDefined();
        expect(secondEvent).toBeDefined();
        expect(firstEvent.id).not.toBe(secondEvent.id);
        const firstRecords = await chat.waitForEventTokens(firstEvent.id, [pushToken]);
        const secondRecords = await chat.waitForEventTokens(secondEvent.id, [pushToken]);
        expect(firstRecords).toHaveLength(1);
        expect(secondRecords).toHaveLength(1);
        expect(firstRecords[0].tag).toBe(`chat:${SQUAD_ID}`);
        expect(secondRecords[0].tag).toBe(firstRecords[0].tag);
        expect(firstRecords[0].renotify).toBe(true);
        expect(secondRecords[0].renotify).toBe(true);
    } finally {
        notifications.restoreUsers(snapshots);
        await fixtures.clearChatMessage(SQUAD_ID, firstId);
        await fixtures.clearChatMessage(SQUAD_ID, secondId);
        chat.cleanupMessageNotifications([firstRef, secondRef]);
    }
});

test('D3 - rejeu du POST du meme message : aucun second evenement', async ({request}) => {
    test.setTimeout(120_000);
    const session = await notifications.accessToken(request, ACTOR);
    const authorId = fixtures.userId(AUTHOR);
    const recipient = chat.squadMembers(SQUAD_ID)
        .find((member) => member.username === 'FluiditeUser_4');
    if (!recipient) throw new Error('Destinataire de fixture absent');
    const pushToken = token('d3', 'recipient');
    const snapshots = notifications.snapshotUsers([recipient.username]);
    const messageId = `e2e-d3-${Date.now().toString(36)}`;
    const ref = chat.chatScopeRef(SQUAD_ID, messageId);
    try {
        notifications.setPushTokens({[recipient.username]: pushToken});
        await fixtures.seedChatMessage(SQUAD_ID, messageId, {
            authorId, authorUsername: AUTHOR, text: 'D3 rejeu',
        });
        const first = await chat.postMessageNotify(request, session, SQUAD_ID, messageId);
        expect(first.status()).toBe(202);
        expect((await first.json() as {status: string}).status).toBe('queued');
        const replay = await chat.postMessageNotify(request, session, SQUAD_ID, messageId);
        expect(replay.status()).toBe(202);
        expect((await replay.json() as {status: string}).status).toBe('ignored');

        const events = chat.messageNotificationEvents(ref);
        expect(events).toHaveLength(1);
        expect(chat.messageLedgerCount(ref)).toBe(1);
        const records = await chat.waitForEventTokens(events[0].id, [pushToken]);
        expect(records).toHaveLength(1);
        expect(records[0].token).toBe(pushToken);
    } finally {
        notifications.restoreUsers(snapshots);
        await fixtures.clearChatMessage(SQUAD_ID, messageId);
        chat.cleanupMessageNotifications([ref]);
    }
});
