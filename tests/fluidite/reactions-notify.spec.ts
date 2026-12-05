import {randomUUID} from 'node:crypto';
import {test, expect} from './base';
import * as notifications from './notificationFixtures';
import * as fixtures from './reactionFixtures';

const ACTOR = 'FluiditeDemo';
const AUTHOR = 'FluiditeUser_2';

function token(label: string): string {
    // Le transport E2E n'accepte que les jetons `e2e-notification-…`
    // (services/e2e_push_transport.py TOKEN_RE).
    return `e2e-notification-reaction-${label}-${Date.now().toString(36)}`;
}

test('R1 - chat notify : 503 transport local puis refus sans effet de bord', async ({request}) => {
    test.setTimeout(120_000);
    const session = await notifications.accessToken(request, ACTOR);
    const squadId = notifications.SQUAD_ID;
    const actorId = fixtures.userId(ACTOR);
    const authorId = fixtures.userId(AUTHOR);
    const messageId = `e2e-r1-${Date.now().toString(36)}`;
    const ref = fixtures.chatTargetRef(squadId, messageId);
    let stopped = false;
    try {
        await fixtures.seedChatMessage(squadId, messageId, {
            authorId,
            authorUsername: AUTHOR,
            text: 'E2E R1',
            reactions: {[String(actorId)]: 'tchin'},
        });
        await fixtures.stopFirebase();
        stopped = true;
        const unavailable = await fixtures.postChatNotify(
            request, session, squadId, messageId, 'tchin',
        );
        expect(unavailable.status()).toBe(503);
        expect(fixtures.ledgerCount(actorId, 'chat_message', ref)).toBe(0);
        expect(fixtures.reactionEvents('chat_message', ref)).toHaveLength(0);

        await fixtures.startFirebase();
        stopped = false;

        const unknown = await fixtures.postChatNotify(request, session, squadId, messageId, 'inconnue');
        expect(unknown.status()).toBe(422);
        const legacy = await fixtures.postChatNotify(request, session, squadId, messageId, 'cul_sec');
        expect(legacy.status()).toBe(422);
        const badId = await fixtures.postChatNotify(request, session, squadId, 'bad.id', 'tchin');
        expect(badId.status()).toBe(422);
        const outsider = await fixtures.postChatNotify(request, session, 999999, messageId, 'tchin');
        expect(outsider.status()).toBe(403);

        expect(fixtures.ledgerCount(actorId, 'chat_message', ref)).toBe(0);
        expect(fixtures.reactionEvents('chat_message', ref)).toHaveLength(0);
    } finally {
        if (stopped) await fixtures.startFirebase();
        await fixtures.clearChatMessage(squadId, messageId);
        fixtures.cleanupReactions({
            actorIds: [actorId], chatRefs: [ref], excuseRefs: [], aperoIds: [],
        });
    }
});

test('R2 - chat notify : une seule alerte par acteur et par message', async ({request}) => {
    test.setTimeout(180_000);
    const session = await notifications.accessToken(request, ACTOR);
    const squadId = notifications.SQUAD_ID;
    const actorId = fixtures.userId(ACTOR);
    const authorId = fixtures.userId(AUTHOR);
    const messageId = `e2e-r2-${Date.now().toString(36)}`;
    const selfId = `e2e-r2-self-${Date.now().toString(36)}`;
    const ref = fixtures.chatTargetRef(squadId, messageId);
    const selfRef = fixtures.chatTargetRef(squadId, selfId);
    const pushToken = token('r2');
    const users = notifications.snapshotUsers([AUTHOR]);
    try {
        notifications.setPushTokens({[AUTHOR]: pushToken});
        await fixtures.seedChatMessage(squadId, messageId, {
            authorId,
            authorUsername: AUTHOR,
            text: 'E2E R2',
        });
        await fixtures.rtdbPut(`${fixtures.chatMessagePath(squadId, messageId)}/reactions/${actorId}`, 'tchin');
        const rtdbMessage = await fixtures.rtdbGet(fixtures.chatMessagePath(squadId, messageId));
        const first = await fixtures.postChatNotify(request, session, squadId, messageId, 'tchin');
        const firstBody = await first.json() as {status: string};
        expect(first.status(), JSON.stringify({rtdbMessage, firstBody})).toBe(202);
        expect(firstBody.status, JSON.stringify({rtdbMessage, firstBody})).toBe('queued');

        const [event] = fixtures.reactionEvents('chat_message', ref);
        expect(event).toBeDefined();
        await notifications.waitForRecords((records) =>
            records.some((record) => record.event_id === event.id && record.token === pushToken));

        await fixtures.rtdbPut(`${fixtures.chatMessagePath(squadId, messageId)}/reactions/${actorId}`, 'pinte_dor');
        const second = await fixtures.postChatNotify(request, session, squadId, messageId, 'pinte_dor');
        expect(second.status()).toBe(202);
        expect((await second.json() as {status: string}).status).toBe('ignored');
        expect(fixtures.ledgerCount(actorId, 'chat_message', ref)).toBe(1);
        expect(fixtures.reactionEvents('chat_message', ref)).toHaveLength(1);

        await fixtures.seedChatMessage(squadId, selfId, {
            authorId: actorId,
            authorUsername: ACTOR,
            text: 'E2E R2 self',
            reactions: {[String(actorId)]: 'tchin'},
        });
        const self = await fixtures.postChatNotify(request, session, squadId, selfId, 'tchin');
        expect(self.status()).toBe(202);
        expect((await self.json() as {status: string}).status).toBe('ignored');
        expect(fixtures.ledgerCount(actorId, 'chat_message', selfRef)).toBe(0);
        expect(fixtures.reactionEvents('chat_message', selfRef)).toHaveLength(0);
    } finally {
        notifications.restoreUsers(users);
        await fixtures.clearChatMessage(squadId, messageId);
        await fixtures.clearChatMessage(squadId, selfId);
        fixtures.cleanupReactions({
            actorIds: [actorId], chatRefs: [ref, selfRef], excuseRefs: [], aperoIds: [],
        });
    }
});

test('R3 - excuse : rejeu exact operation_id sans second toggle', async ({request}) => {
    test.setTimeout(120_000);
    const session = await notifications.accessToken(request, ACTOR);
    const squadId = notifications.SQUAD_ID;
    const actorId = fixtures.userId(ACTOR);
    const fixture = fixtures.createExcuseFixture(squadId, ACTOR, 'FluiditeUser_3');
    const ref = String(fixture.participantId);
    const operationId = randomUUID();
    const pushToken = token('r3');
    const users = notifications.snapshotUsers(['FluiditeUser_3']);
    try {
        notifications.setPushTokens({FluiditeUser_3: pushToken});
        const first = await fixtures.postExcuseReaction(
            request, session, squadId, fixture.aperoId, fixture.targetId, 'tchin', operationId,
        );
        const firstBody = await first.json() as {counts: Record<string, number>; mine: string | null};
        expect(first.status(), JSON.stringify(firstBody)).toBe(200);
        expect(firstBody.mine, JSON.stringify(firstBody)).toBe('tchin');
        expect(firstBody.counts.tchin, JSON.stringify(firstBody)).toBe(1);

        // L'auteur de l'excuse reçoit réellement l'alerte (enveloppe valide de bout en bout).
        const [excuseEvent] = fixtures.reactionEvents('excuse', ref);
        expect(excuseEvent).toBeDefined();
        await notifications.waitForRecords((records) =>
            records.some((record) => record.event_id === excuseEvent.id && record.token === pushToken));

        const replay = await fixtures.postExcuseReaction(
            request, session, squadId, fixture.aperoId, fixture.targetId, 'tchin', operationId,
        );
        expect(replay.status()).toBe(200);
        expect(await replay.json()).toEqual(firstBody);

        const conflict = await fixtures.postExcuseReaction(
            request, session, squadId, fixture.aperoId, fixture.targetId, 'pinte_dor', operationId,
        );
        expect(conflict.status()).toBe(400);

        expect(fixtures.operationCount(actorId)).toBe(1);
        expect(fixtures.ledgerCount(actorId, 'excuse', ref)).toBe(1);
        expect(fixtures.reactionEvents('excuse', ref)).toHaveLength(1);
    } finally {
        notifications.restoreUsers(users);
        fixtures.cleanupReactions({
            actorIds: [actorId], chatRefs: [], excuseRefs: [ref], aperoIds: [fixture.aperoId],
        });
    }
});

test('R4 - excuse : une alerte max, pas de legacy, pas d auto-notification', async ({request}) => {
    test.setTimeout(120_000);
    const session = await notifications.accessToken(request, ACTOR);
    const squadId = notifications.SQUAD_ID;
    const actorId = fixtures.userId(ACTOR);
    const target = fixtures.createExcuseFixture(squadId, ACTOR, 'FluiditeUser_4');
    const legacy = fixtures.createExcuseFixture(squadId, ACTOR, 'FluiditeUser_5');
    const own = fixtures.createExcuseFixture(squadId, 'FluiditeUser_6', ACTOR);
    const targetRef = String(target.participantId);
    const legacyRef = String(legacy.participantId);
    const ownRef = String(own.participantId);
    try {
        const first = await fixtures.postExcuseReaction(
            request, session, squadId, target.aperoId, target.targetId, 'tchin', randomUUID(),
        );
        const firstBody = await first.json() as {counts: Record<string, number>; mine: string | null};
        expect(first.status(), JSON.stringify(firstBody)).toBe(200);
        const second = await fixtures.postExcuseReaction(
            request, session, squadId, target.aperoId, target.targetId, 'pinte_dor', randomUUID(),
        );
        expect(second.status()).toBe(200);
        expect(fixtures.ledgerCount(actorId, 'excuse', targetRef)).toBe(1);
        expect(fixtures.reactionEvents('excuse', targetRef)).toHaveLength(1);

        fixtures.seedLegacyExcuseReaction(legacy.participantId, actorId);
        const legacyResponse = await fixtures.postExcuseReaction(
            request, session, squadId, legacy.aperoId, legacy.targetId, 'cul_sec', randomUUID(),
        );
        const legacyBody = await legacyResponse.json() as {counts: Record<string, number>; mine: string | null};
        expect(legacyResponse.status(), JSON.stringify(legacyBody)).toBe(200);
        expect(legacyBody.mine, JSON.stringify(legacyBody)).toBeNull();
        expect(fixtures.ledgerCount(actorId, 'excuse', legacyRef)).toBe(0);
        expect(fixtures.reactionEvents('excuse', legacyRef)).toHaveLength(0);

        const self = await fixtures.postExcuseReaction(
            request, session, squadId, own.aperoId, own.targetId, 'tchin', randomUUID(),
        );
        expect(self.status()).toBe(200);
        expect(fixtures.ledgerCount(actorId, 'excuse', ownRef)).toBe(0);
        expect(fixtures.reactionEvents('excuse', ownRef)).toHaveLength(0);
    } finally {
        fixtures.cleanupReactions({
            actorIds: [actorId],
            chatRefs: [],
            excuseRefs: [targetRef, legacyRef, ownRef],
            aperoIds: [target.aperoId, legacy.aperoId, own.aperoId],
        });
    }
});

test('R7 - chat beer-call : route dediee, 403/404/422 et alerte unique', async ({request}) => {
    test.setTimeout(120_000);
    const session = await notifications.accessToken(request, ACTOR);
    const squadId = notifications.SQUAD_ID;
    const actorId = fixtures.userId(ACTOR);
    const authorId = fixtures.userId(AUTHOR);
    const apero = notifications.createDiscussionApero(`E2E R7 ${Date.now().toString(36)}`, AUTHOR);
    const messageId = `e2e-r7-${Date.now().toString(36)}`;
    const ref = fixtures.beerCallTargetRef(squadId, apero.aperoId, messageId);
    try {
        await fixtures.seedBeerCallMessage(squadId, apero.aperoId, messageId, {
            authorId,
            authorUsername: AUTHOR,
            text: 'E2E R7 beer call',
        });
        await fixtures.rtdbPut(`${fixtures.beerCallMessagePath(squadId, apero.aperoId, messageId)}/reactions/${actorId}`, 'tchin');
        const rtdbMessage = await fixtures.rtdbGet(fixtures.beerCallMessagePath(squadId, apero.aperoId, messageId));
        const queued = await fixtures.postBeerCallChatNotify(
            request, session, squadId, `bc_${apero.aperoId}`, messageId, 'tchin',
        );
        const queuedBody = await queued.json() as {status: string};
        expect(queued.status(), JSON.stringify({rtdbMessage, queuedBody})).toBe(202);
        expect(queuedBody.status, JSON.stringify({rtdbMessage, queuedBody})).toBe('queued');
        expect(fixtures.ledgerCount(actorId, 'chat_message', ref)).toBe(1);
        expect(fixtures.reactionEvents('chat_message', ref)).toHaveLength(1);

        const missing = await fixtures.postBeerCallChatNotify(
            request, session, squadId, 'bc_999999', messageId, 'tchin',
        );
        expect(missing.status()).toBe(404);
        const invalid = await fixtures.postBeerCallChatNotify(
            request, session, squadId, 'bad', messageId, 'tchin',
        );
        expect(invalid.status()).toBe(422);
        const outsider = await fixtures.postBeerCallChatNotify(
            request, session, 999999, `bc_${apero.aperoId}`, messageId, 'tchin',
        );
        expect(outsider.status()).toBe(403);
        const legacy = await fixtures.postBeerCallChatNotify(
            request, session, squadId, `bc_${apero.aperoId}`, messageId, 'cul_sec',
        );
        expect(legacy.status()).toBe(422);
    } finally {
        await fixtures.clearBeerCallMessage(squadId, apero.aperoId, messageId);
        fixtures.cleanupReactions({
            actorIds: [actorId], chatRefs: [ref], excuseRefs: [], aperoIds: [],
        });
        await notifications.cleanupDiscussionFixtures([apero.aperoId], [apero.photoPath], []);
    }
});

