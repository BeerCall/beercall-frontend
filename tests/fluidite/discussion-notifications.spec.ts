import {test, expect} from './base';
import {assertReleaseIsolation} from './releaseIsolation';
import * as fixtures from './notificationFixtures';
import type {EventRecord, UserSnapshot} from './notificationFixtures';

const OWNER = 'FluiditeUser_1';
const A = 'FluiditeDemo';
const B = 'FluiditeUser_2';
const C = 'FluiditeUser_3';
const D = 'FluiditeUser_4';
const E = 'FluiditeUser_5';
const F = 'FluiditeUser_6';
const WATCHER = 'FluiditeUser_7';

function nonce(): string {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function token(name: string): string {
    return `e2e-notification-${name}`;
}

function byUsername(users: UserSnapshot[]): Map<string, UserSnapshot> {
    return new Map(users.map((user) => [user.username, user]));
}

function recipients(event: EventRecord): number[] {
    return fixtures.payloadRecipients(event);
}

function completedIds(event: EventRecord): number[] {
    const value = fixtures.payloadField<unknown>(event, 'push_completed');
    return Array.isArray(value) ? value.filter((item): item is number => typeof item === 'number') : [];
}

function rejectedReasons(event: EventRecord): Record<string, string> {
    const value = fixtures.payloadField<unknown>(event, 'push_rejected');
    if (!value || typeof value !== 'object') return {};
    return value as Record<string, string>;
}

async function assertEventTokens(eventId: string, expected: string[]): Promise<EventRecord> {
    const event = await fixtures.waitForEventDispatched(eventId);
    const records = await fixtures.readSinkRecords();
    expect(fixtures.tokensForEvent(records, eventId).sort()).toEqual([...expected].sort());
    return event;
}

async function waitForCompleted(eventId: string, userIds: number[], timeoutMs: number = 30_000): Promise<EventRecord> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const event = fixtures.eventForId(eventId);
        if (userIds.every((id) => completedIds(event).includes(id))) return event;
        await fixtures.sleep(200);
    }
    throw new Error('Issues terminales attendues absentes dans le délai borné');
}

function tmpLabel(prefix: string): string {
    return `${prefix} ${nonce()}`;
}

test('C1 — discussion recipients and owner reply', async ({browser, request}) => {
    test.setTimeout(240_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const tokens: Record<string, string | null> = {
        [OWNER]: token(`c1-${n}-p`), [A]: token(`c1-${n}-a`), [B]: token(`c1-${n}-b`),
        [C]: token(`c1-${n}-c`), [D]: token(`c1-${n}-d`),
    };
    const users = fixtures.snapshotUsers([OWNER, A, B, C, D]);
    const membership = fixtures.snapshotMembership([B]);
    fixtures.setPushTokens(tokens);
    const apero = fixtures.createDiscussionApero(tmpLabel('E2E notify C1'), OWNER);
    const other = fixtures.createDiscussionApero(tmpLabel('E2E notify C1 other'), D);
    const watch = fixtures.createConsumerWatch();
    const watcher = await fixtures.openWatcher(browser, request, WATCHER);
    const eventIds: string[] = [];
    try {
        watch.assertStable('C1 start');
        const ownerSession = await fixtures.accessToken(request, OWNER);
        const aSession = await fixtures.accessToken(request, A);
        const bSession = await fixtures.accessToken(request, B);
        const owner = byUsername(users).get(OWNER)!;
        const a = byUsername(users).get(A)!;
        const b = byUsername(users).get(B)!;

        const ownerComment = await fixtures.postComment(request, ownerSession, apero, 'Avis du propriétaire');
        const ownerEvent = fixtures.eventForComment(ownerComment.id);
        eventIds.push(ownerEvent.id);
        await assertEventTokens(ownerEvent.id, []);
        expect(recipients(ownerEvent)).toEqual([]);

        const first = await fixtures.postComment(request, aSession, apero, 'Premier commentaire A');
        const firstEvent = fixtures.eventForComment(first.id);
        eventIds.push(firstEvent.id);
        await assertEventTokens(firstEvent.id, [tokens[OWNER]!]);
        expect(recipients(firstEvent).sort()).toEqual([owner.id].sort());
        await fixtures.waitForWsFrame(watcher.frames, (frame) => frame.type === 'PHOTO_COMMENT'
            && frame.action === 'CREATE' && frame.comment_id === first.id);

        const reply = await fixtures.postComment(request, ownerSession, apero, 'Réponse du propriétaire');
        const replyEvent = fixtures.eventForComment(reply.id);
        eventIds.push(replyEvent.id);
        await assertEventTokens(replyEvent.id, [tokens[A]!]);
        expect(recipients(replyEvent)).toEqual([a.id]);

        const second = await fixtures.postComment(request, bSession, apero, 'Commentaire B');
        const secondEvent = fixtures.eventForComment(second.id);
        eventIds.push(secondEvent.id);
        await assertEventTokens(secondEvent.id, [tokens[OWNER]!, tokens[A]!]);
        expect(recipients(secondEvent).sort()).toEqual([owner.id, a.id].sort());

        const again = await fixtures.postComment(request, aSession, apero, 'A commente encore');
        const againEvent = fixtures.eventForComment(again.id);
        eventIds.push(againEvent.id);
        await assertEventTokens(againEvent.id, [tokens[OWNER]!, tokens[B]!]);
        expect(recipients(againEvent).sort()).toEqual([owner.id, b.id].sort());

        const deleted = await fixtures.deleteComment(request, bSession, apero, second.id);
        expect(deleted).toBe(204);
        const deleteEvent = fixtures.eventForComment(second.id, 'DELETE');
        eventIds.push(deleteEvent.id);
        await fixtures.waitForEventDispatched(deleteEvent.id);
        expect(fixtures.tokensForEvent(await fixtures.readSinkRecords(), deleteEvent.id)).toEqual([]);
        await fixtures.waitForWsFrame(watcher.frames, (frame) => frame.type === 'PHOTO_COMMENT'
            && frame.action === 'DELETE' && frame.comment_id === second.id);

        const otherComment = await fixtures.postComment(request, aSession, other, 'Autre photo apéro');
        const otherEvent = fixtures.eventForComment(otherComment.id);
        eventIds.push(otherEvent.id);
        await assertEventTokens(otherEvent.id, [tokens[D]!]);
        expect(recipients(otherEvent)).toEqual([byUsername(users).get(D)!.id]);

        fixtures.setSquadMembership([B], false);
        const afterLeave = await fixtures.postComment(request, aSession, apero, 'Après départ de B');
        const afterLeaveEvent = fixtures.eventForComment(afterLeave.id);
        eventIds.push(afterLeaveEvent.id);
        await assertEventTokens(afterLeaveEvent.id, [tokens[OWNER]!]);

        fixtures.setSquadMembership([B], true);
        fixtures.setPushTokens({[B]: null});
        const noToken = await fixtures.postComment(request, aSession, apero, 'Sans token pour B');
        const noTokenEvent = fixtures.eventForComment(noToken.id);
        eventIds.push(noTokenEvent.id);
        await assertEventTokens(noTokenEvent.id, [tokens[OWNER]!]);
        expect(recipients(noTokenEvent).sort()).toEqual([owner.id, b.id].sort());

        fixtures.assertNoPrivateFields(watcher.frames, Object.values(tokens).filter((value): value is string => Boolean(value)));
        watch.assertStable('C1 end');
    } finally {
        await watcher.close('C1-watcher');
        fixtures.restoreMembership(membership);
        fixtures.restoreUsers(users);
        fixtures.cleanupDiscussionFixtures([apero.aperoId, other.aperoId],
            [apero.photoPath, other.photoPath], eventIds);
    }
});

test('C2 — discussion durable outcomes and privacy', async ({browser, request}) => {
    test.setTimeout(240_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const tokens: Record<string, string | null> = {
        [OWNER]: token(`c2-${n}-p`), [A]: token(`c2-${n}-a`), [B]: token(`c2-${n}-b`),
        [C]: token(`c2-${n}-c`), [D]: token(`c2-${n}-d`), [E]: token(`c2-${n}-e`),
        [F]: token(`c2-${n}-f`),
    };
    const users = fixtures.snapshotUsers([OWNER, A, B, C, D, E, F]);
    const membership = fixtures.snapshotMembership([F]);
    fixtures.setPushTokens(tokens);
    const apero = fixtures.createDiscussionApero(tmpLabel('E2E notify C2'), OWNER);
    const watch = fixtures.createConsumerWatch();
    const watcher = await fixtures.openWatcher(browser, request, WATCHER);
    const eventIds: string[] = [];
    try {
        watch.assertStable('C2 start');
        const sessions = {
            [A]: await fixtures.accessToken(request, A),
            [B]: await fixtures.accessToken(request, B),
            [C]: await fixtures.accessToken(request, C),
            [D]: await fixtures.accessToken(request, D),
            [E]: await fixtures.accessToken(request, E),
            [F]: await fixtures.accessToken(request, F),
        };
        const previousSessions: Array<[string, string]> = [A, B, C, D, F].map((username) => [
            username, sessions[username as keyof typeof sessions],
        ]);
        for (const [username, session] of previousSessions) {
            const comment = await fixtures.postComment(request, session, apero, `Précédent ${username}`);
            eventIds.push(fixtures.eventForComment(comment.id).id);
        }
        fixtures.setPushTokens({[D]: null});
        fixtures.setSquadMembership([F], false);
        fixtures.setSinkScenario(tokens[OWNER]!, 'accepted');
        fixtures.setSinkScenario(tokens[A]!, 'rejected_unregistered');
        fixtures.setSinkScenario(tokens[B]!, 'pending_authorization');
        fixtures.setSinkScenario(tokens[C]!, 'accepted');
        fixtures.setSinkScenario(tokens[E]!, 'accepted');

        const target = await fixtures.postComment(request, sessions[E], apero, 'Cible durable C2');
        const targetEvent = fixtures.eventForComment(target.id);
        eventIds.push(targetEvent.id);
        const targetTokens = [tokens[OWNER]!, tokens[A]!, tokens[B]!, tokens[C]!];
        await fixtures.waitForRecords((records) => {
            const seen = fixtures.tokensForEvent(records, targetEvent.id);
            return targetTokens.every((value) => seen.includes(value));
        });
        fixtures.setSinkScenario(tokens[B]!, 'accepted');
        const owner = byUsername(users).get(OWNER)!;
        const a = byUsername(users).get(A)!;
        const b = byUsername(users).get(B)!;
        const c = byUsername(users).get(C)!;
        const d = byUsername(users).get(D)!;
        const event = await waitForCompleted(targetEvent.id, [owner.id, b.id, c.id]);
        const finalEvent = await fixtures.waitForEventDispatched(event.id);
        const finalRecords = await fixtures.readSinkRecords();
        const finalTokenSet = fixtures.tokensForEvent(finalRecords, finalEvent.id);
        expect(new Set(finalTokenSet)).toEqual(new Set(targetTokens));
        expect(fixtures.recordsForEvent(finalRecords, finalEvent.id)
            .filter((record) => record.token === tokens[A]!)).toHaveLength(1);
        expect(fixtures.recordsForEvent(finalRecords, finalEvent.id)
            .filter((record) => record.token === tokens[B]!).length).toBeGreaterThanOrEqual(2);
        expect(fixtures.recordsForEvent(finalRecords, finalEvent.id)
            .filter((record) => record.token === tokens[OWNER]!)).toHaveLength(1);
        expect(fixtures.recordsForEvent(finalRecords, finalEvent.id)
            .filter((record) => record.token === tokens[C]!)).toHaveLength(1);
        expect(fixtures.recordsForEvent(finalRecords, finalEvent.id)
            .filter((record) => record.token === tokens[E]!)).toHaveLength(0);
        expect(recipients(finalEvent)).not.toContain(byUsername(users).get(E)!.id);
        expect(recipients(finalEvent)).not.toContain(byUsername(users).get(F)!.id);
        expect(recipients(finalEvent)).toContain(d.id);
        const reasons = rejectedReasons(finalEvent);
        expect(reasons[String(a.id)]).toBe('unregistered');
        expect(reasons[String(d.id)]).toBe('no_token');
        expect(completedIds(finalEvent).sort()).toEqual([owner.id, b.id, c.id].sort());

        fixtures.assertNoPrivateFields(watcher.frames, Object.values(tokens).filter((value): value is string => Boolean(value)));
        fixtures.assertNoPushLeakInLogs(Object.values(tokens).filter((value): value is string => Boolean(value)));
        watch.assertStable('C2 end');
    } finally {
        await watcher.close('C2-watcher');
        fixtures.restoreMembership(membership);
        fixtures.restoreUsers(users);
        fixtures.cleanupDiscussionFixtures([apero.aperoId], [apero.photoPath], eventIds);
    }
});

test('C3 — discussion transaction and no historical replay', async ({browser, request}) => {
    test.setTimeout(240_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const tokens: Record<string, string> = {
        [OWNER]: token(`c3-${n}-p`), [A]: token(`c3-${n}-a`),
        [B]: token(`c3-${n}-b`), [C]: token(`c3-${n}-c`),
    };
    const users = fixtures.snapshotUsers([OWNER, A, B, C]);
    fixtures.setPushTokens(tokens);
    const apero = fixtures.createDiscussionApero(tmpLabel('E2E notify C3'), OWNER);
    const failureApero = fixtures.createDiscussionApero(tmpLabel('E2E notify C3 fail'), OWNER);
    const watch = fixtures.createConsumerWatch();
    const watcher = await fixtures.openWatcher(browser, request, WATCHER);
    const eventIds: string[] = [];
    try {
        watch.assertStable('C3 start');
        const ownerSession = await fixtures.accessToken(request, OWNER);
        const aSession = await fixtures.accessToken(request, A);
        const bSession = await fixtures.accessToken(request, B);
        const cSession = await fixtures.accessToken(request, C);
        for (const value of Object.values(tokens)) fixtures.setSinkScenario(value, 'accepted', 1_500);
        const owner = byUsername(users).get(OWNER)!;
        const a = byUsername(users).get(A)!;
        const b = byUsername(users).get(B)!;
        const c = byUsername(users).get(C)!;
        const previous = await fixtures.postComment(request, aSession, apero, 'Précédent concurrence');
        eventIds.push(fixtures.eventForComment(previous.id).id);

        const bPromise = request.post(fixtures.commentPath(apero.aperoId, apero.ownerId), {
            headers: {Authorization: `Bearer ${bSession}`}, data: {content: 'Concurrent B'},
        });
        const cPromise = request.post(fixtures.commentPath(apero.aperoId, apero.ownerId), {
            headers: {Authorization: `Bearer ${cSession}`}, data: {content: 'Concurrent C'},
        });
        watch.assertStable('C3 during');
        const [bResponse, cResponse] = await Promise.all([bPromise, cPromise]);
        expect(bResponse.status()).toBe(201);
        expect(cResponse.status()).toBe(201);
        const bId = ((await bResponse.json()) as {id: number}).id;
        const cId = ((await cResponse.json()) as {id: number}).id;
        const ordered = bId < cId ? [{id: bId, user: b}, {id: cId, user: c}] : [{id: cId, user: c}, {id: bId, user: b}];
        const orderedEvents = ordered.map((entry) => fixtures.eventForComment(entry.id));
        eventIds.push(...orderedEvents.map((event) => event.id));
        for (const event of orderedEvents) await fixtures.waitForEventDispatched(event.id, 60_000);
        expect(recipients(orderedEvents[0]).sort()).toEqual([owner.id, a.id].sort());
        expect(recipients(orderedEvents[1]).sort()).toEqual([owner.id, a.id, ordered[0].user.id].sort());
        const expectedPerEvent = [
            {event: orderedEvents[0], expected: [tokens[OWNER], tokens[A]]},
            {event: orderedEvents[1], expected: [tokens[OWNER], tokens[A], tokens[ordered[0].user.username]]},
        ];
        const allRecords = await fixtures.readSinkRecords();
        for (const entry of expectedPerEvent) {
            const eventRecords = fixtures.recordsForEvent(allRecords, entry.event.id);
            for (const tokenValue of entry.expected) {
                expect(eventRecords.filter((record) => record.token === tokenValue)).toHaveLength(1);
            }
            const unexpected = Object.values(tokens).filter((value) => !entry.expected.includes(value));
            for (const tokenValue of unexpected) {
                expect(eventRecords.filter((record) => record.token === tokenValue)).toHaveLength(0);
            }
        }
        await fixtures.waitForWsFrame(watcher.frames, (frame) => frame.type === 'PHOTO_COMMENT'
            && frame.action === 'CREATE' && frame.comment_id === bId);
        await fixtures.waitForWsFrame(watcher.frames, (frame) => frame.type === 'PHOTO_COMMENT'
            && frame.action === 'CREATE' && frame.comment_id === cId);

        const marker = `E2E fail ${n}`;
        const constraint = 'e2e_notify_fail_' + n.replace(/[^a-z0-9]/gi, '');
        try {
            fixtures.addFailureConstraint(marker, constraint);
            const failed = await request.post(fixtures.commentPath(failureApero.aperoId, failureApero.ownerId), {
                headers: {Authorization: `Bearer ${aSession}`}, data: {content: marker},
            });
            expect(failed.ok()).toBeFalsy();
            expect(fixtures.countFixtureComments(failureApero.aperoId, marker)).toBe(0);
            expect(fixtures.countFixtureEvents(failureApero.aperoId)).toBe(0);
        } finally {
            fixtures.dropFailureConstraint(constraint);
        }

        const deleted = fixtures.insertDeletedBeforeDispatch(failureApero, owner.id);
        eventIds.push(deleted.eventId);
        const deletedEvent = await fixtures.waitForEventDispatched(deleted.eventId);
        expect(fixtures.tokensForEvent(await fixtures.readSinkRecords(), deleted.eventId)).toEqual([]);
        expect(rejectedReasons(deletedEvent)[String(owner.id)]).toBe('comment_deleted');

        const legacyId = fixtures.insertLegacyPhotoCommentEvent(failureApero);
        eventIds.push(legacyId);
        const legacyEvent = await fixtures.waitForEventDispatched(legacyId);
        expect(fixtures.tokensForEvent(await fixtures.readSinkRecords(), legacyId)).toEqual([]);
        expect(legacyEvent.payload.push_kind).toBeUndefined();
        await fixtures.waitForWsFrame(watcher.frames, (frame) => frame.type === 'PHOTO_COMMENT'
            && frame.action === 'CREATE' && frame.beer_call_id === failureApero.aperoId);

        const ownerFirst = await fixtures.postComment(request, ownerSession, failureApero, 'Premier propriétaire');
        const ownerEvent = fixtures.eventForComment(ownerFirst.id);
        eventIds.push(ownerEvent.id);
        await assertEventTokens(ownerEvent.id, []);
        expect(recipients(ownerEvent)).toEqual([]);

        fixtures.assertNoPrivateFields(watcher.frames, Object.values(tokens));
        watch.assertStable('C3 end');
    } finally {
        await watcher.close('C3-watcher');
        fixtures.restoreUsers(users);
        fixtures.cleanupDiscussionFixtures([apero.aperoId, failureApero.aperoId],
            [apero.photoPath, failureApero.photoPath], eventIds);
    }
});
