import {test, expect} from './base';
import {assertReleaseIsolation} from './releaseIsolation';
import * as fixtures from './notificationFixtures';
import type {AperoFixture, EventRecord, UserSnapshot, Watcher} from './notificationFixtures';

const OWNER = 'FluiditeUser_1';
const A = 'FluiditeDemo';
const B = 'FluiditeUser_2';
const C = 'FluiditeUser_3';
const D = 'FluiditeUser_4';
const E = 'FluiditeUser_5';
const F = 'FluiditeUser_6';
const WATCHER = 'FluiditeUser_7';
const H = 'FluiditeUser_7';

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

function ids(values: Array<number | undefined>): number[] {
    return values.filter((value): value is number => typeof value === 'number');
}

function photos(values: Array<string | undefined>): string[] {
    return values.filter((value): value is string => typeof value === 'string');
}

test('C1 — discussion recipients and owner reply', async ({browser, request}) => {
    test.setTimeout(240_000);
    const baseURL = process.env.FLUIDITE_BASE_URL;
    assertReleaseIsolation(baseURL);
    const n = nonce();
    const tokens: Record<string, string | null> = {
        [OWNER]: token(`c1-${n}-p`), [A]: token(`c1-${n}-a`), [B]: token(`c1-${n}-b`),
        [C]: token(`c1-${n}-c`), [D]: token(`c1-${n}-d`),
    };
    const users = fixtures.snapshotUsers([OWNER, A, B, C, D]);
    const membership = fixtures.snapshotMembership([B]);
    const watch = fixtures.createConsumerWatch();
    const eventIds: string[] = [];
    let apero: AperoFixture | null = null;
    let other: AperoFixture | null = null;
    let watcher: Watcher | null = null;
    let failure: unknown = null;
    try {
        fixtures.setPushTokens(tokens);
        apero = fixtures.createDiscussionApero(tmpLabel('E2E notify C1'), OWNER);
        other = fixtures.createDiscussionApero(tmpLabel('E2E notify C1 other'), D);
        watcher = await fixtures.openWatcher(browser, request, WATCHER, baseURL);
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
        expect(recipients(firstEvent)).toEqual([owner.id]);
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

        const afterDelete = await fixtures.postComment(request, aSession, apero, 'Après suppression B');
        const afterDeleteEvent = fixtures.eventForComment(afterDelete.id);
        eventIds.push(afterDeleteEvent.id);
        await assertEventTokens(afterDeleteEvent.id, [tokens[OWNER]!]);
        expect(recipients(afterDeleteEvent)).toEqual([owner.id]);

        const bRestored = await fixtures.postComment(request, bSession, apero, 'B contribue à nouveau');
        const bRestoredEvent = fixtures.eventForComment(bRestored.id);
        eventIds.push(bRestoredEvent.id);
        await assertEventTokens(bRestoredEvent.id, [tokens[OWNER]!, tokens[A]!]);
        expect(recipients(bRestoredEvent).sort()).toEqual([owner.id, a.id].sort());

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

        fixtures.assertNoPrivateFields(watcher.frames, Object.values(tokens)
            .filter((value): value is string => Boolean(value)));
        watch.assertStable('C1 end');
    } catch (error) {
        failure = error;
        throw error;
    } finally {
        await fixtures.cleanupIndependent([
            async () => { if (watcher) await watcher.close('C1-watcher'); },
            () => fixtures.restoreMembership(membership),
            () => fixtures.restoreUsers(users),
            () => fixtures.cleanupDiscussionFixtures(
                ids([apero?.aperoId, other?.aperoId]),
                photos([apero?.photoPath, other?.photoPath]), eventIds),
        ], failure);
    }
});

test('C2 — discussion durable outcomes and privacy', async ({browser, request}) => {
    test.setTimeout(240_000);
    const baseURL = process.env.FLUIDITE_BASE_URL;
    assertReleaseIsolation(baseURL);
    const n = nonce();
    const tokens: Record<string, string | null> = {
        [OWNER]: token(`c2-${n}-p`), [A]: token(`c2-${n}-a`), [B]: token(`c2-${n}-b`),
        [C]: token(`c2-${n}-c`), [D]: token(`c2-${n}-d`), [E]: token(`c2-${n}-e`),
        [F]: token(`c2-${n}-f`), [H]: token(`c2-${n}-h`),
    };
    const users = fixtures.snapshotUsers([OWNER, A, B, C, D, E, F, H]);
    const membership = fixtures.snapshotMembership([F]);
    const watch = fixtures.createConsumerWatch();
    const eventIds: string[] = [];
    let apero: AperoFixture | null = null;
    let negativeApero: AperoFixture | null = null;
    let watcher: Watcher | null = null;
    let failure: unknown = null;
    try {
        fixtures.setPushTokens(tokens);
        apero = fixtures.createDiscussionApero(tmpLabel('E2E notify C2'), OWNER);
        negativeApero = fixtures.createDiscussionApero(tmpLabel('E2E notify C2 negatives'), OWNER);
        watcher = await fixtures.openWatcher(browser, request, WATCHER, baseURL);
        watch.assertStable('C2 start');
        const sessions = {
            [A]: await fixtures.accessToken(request, A),
            [B]: await fixtures.accessToken(request, B),
            [C]: await fixtures.accessToken(request, C),
            [D]: await fixtures.accessToken(request, D),
            [E]: await fixtures.accessToken(request, E),
            [F]: await fixtures.accessToken(request, F),
            [H]: await fixtures.accessToken(request, H),
        };
        const previousSessions: Array<[string, string]> = [A, B, C, D, F].map((username) => [
            username, sessions[username as keyof typeof sessions],
        ]);
        const preparationEvents: string[] = [];
        for (const [username, session] of previousSessions) {
            const comment = await fixtures.postComment(request, session, apero, `Précédent ${username}`);
            const event = fixtures.eventForComment(comment.id);
            eventIds.push(event.id);
            preparationEvents.push(event.id);
        }
        for (const eventId of preparationEvents) await fixtures.waitForEventDispatched(eventId);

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
        const owner = byUsername(users).get(OWNER)!;
        const a = byUsername(users).get(A)!;
        const b = byUsername(users).get(B)!;
        const c = byUsername(users).get(C)!;
        const d = byUsername(users).get(D)!;
        const h = byUsername(users).get(H)!;
        // The pending-proof below relies on the fixture insert order: A < P < B
        // < C < H. Verify it instead of assuming it silently.
        expect(a.id).toBeLessThan(owner.id);
        expect(owner.id).toBeLessThan(b.id);
        expect(b.id).toBeLessThan(c.id);
        expect(c.id).toBeLessThan(h.id);
        // C (id > B) is terminal after B: its completion proves the pending B
        // response was processed while the event remains unacknowledged.
        await waitForCompleted(targetEvent.id, [owner.id, c.id]);
        const intermediate = fixtures.eventForId(targetEvent.id);
        expect(intermediate.dispatched_at).toBeNull();
        expect(completedIds(intermediate).sort()).toEqual([owner.id, c.id].sort());
        expect(rejectedReasons(intermediate)[String(a.id)]).toBe('unregistered');
        expect(completedIds(intermediate)).not.toContain(b.id);
        expect(rejectedReasons(intermediate)[String(b.id)]).toBeUndefined();
        fixtures.setSinkScenario(tokens[B]!, 'accepted');
        const completed = await waitForCompleted(targetEvent.id, [owner.id, b.id, c.id]);
        const finalEvent = await fixtures.waitForEventDispatched(completed.id);
        const finalRecords = await fixtures.readSinkRecords();
        expect(new Set(fixtures.tokensForEvent(finalRecords, finalEvent.id))).toEqual(new Set(targetTokens));
        const countFor = (tokenValue: string): number => fixtures.recordsForEvent(finalRecords, finalEvent.id)
            .filter((record) => record.token === tokenValue).length;
        expect(countFor(tokens[A]!)).toBe(1);
        expect(countFor(tokens[B]!)).toBeGreaterThanOrEqual(2);
        expect(countFor(tokens[B]!)).toBeLessThanOrEqual(6);
        expect(countFor(tokens[OWNER]!)).toBe(1);
        expect(countFor(tokens[C]!)).toBe(1);
        expect(countFor(tokens[E]!)).toBe(0);
        expect(recipients(finalEvent)).not.toContain(byUsername(users).get(E)!.id);
        expect(recipients(finalEvent)).not.toContain(byUsername(users).get(F)!.id);
        expect(recipients(finalEvent)).toContain(d.id);
        const reasons = rejectedReasons(finalEvent);
        expect(reasons[String(a.id)]).toBe('unregistered');
        expect(reasons[String(d.id)]).toBe('no_token');
        expect(completedIds(finalEvent).sort()).toEqual([owner.id, b.id, c.id].sort());

        const negativePreparation: string[] = [];
        for (const username of [A, B, C, H]) {
            const comment = await fixtures.postComment(request, sessions[username as keyof typeof sessions],
                negativeApero, `Préparation négative ${username}`);
            const event = fixtures.eventForComment(comment.id);
            eventIds.push(event.id);
            negativePreparation.push(event.id);
        }
        for (const eventId of negativePreparation) await fixtures.waitForEventDispatched(eventId);
        fixtures.setSinkScenario(tokens[OWNER]!, 'http_error');
        fixtures.setSinkScenario(tokens[A]!, 'invalid_json');
        fixtures.setSinkScenario(tokens[B]!, 'unknown_status');
        fixtures.setSinkScenario(tokens[C]!, 'timeout');
        fixtures.setSinkScenario(tokens[H]!, 'accepted');
        const negative = await fixtures.postComment(request, sessions[E], negativeApero, 'Cible négatifs réseau');
        const negativeEvent = fixtures.eventForComment(negative.id);
        eventIds.push(negativeEvent.id);
        const negativeRecipients = [tokens[OWNER]!, tokens[A]!, tokens[B]!, tokens[C]!, tokens[H]!];
        await fixtures.waitForRecords((records) => {
            const seen = fixtures.tokensForEvent(records, negativeEvent.id);
            return negativeRecipients.every((value) => seen.includes(value));
        });
        // H has the highest id and is accepted: its completion proves the four
        // transient responses were processed, while the event stays pending.
        await waitForCompleted(negativeEvent.id, [h.id]);
        const negativeIntermediate = fixtures.eventForId(negativeEvent.id);
        expect(negativeIntermediate.dispatched_at).toBeNull();
        expect(completedIds(negativeIntermediate)).toEqual([h.id]);
        expect(rejectedReasons(negativeIntermediate)).toEqual({});
        for (const value of [tokens[OWNER]!, tokens[A]!, tokens[B]!, tokens[C]!]) {
            fixtures.setSinkScenario(value, 'accepted');
        }
        await waitForCompleted(negativeEvent.id, [owner.id, a.id, b.id, c.id, h.id]);
        const negativeFinal = await fixtures.waitForEventDispatched(negativeEvent.id);
        const negativeRecords = await fixtures.readSinkRecords();
        const negativeCounts = negativeRecipients.map((value) => fixtures.recordsForEvent(negativeRecords, negativeFinal.id)
            .filter((record) => record.token === value).length);
        for (const count of negativeCounts.slice(0, 4)) {
            expect(count).toBeGreaterThanOrEqual(2);
            expect(count).toBeLessThanOrEqual(6);
        }
        expect(negativeCounts[4]).toBe(1);
        expect(new Set(fixtures.tokensForEvent(negativeRecords, negativeFinal.id))).toEqual(new Set(negativeRecipients));

        fixtures.assertNoPrivateFields(watcher.frames, Object.values(tokens)
            .filter((value): value is string => Boolean(value)));
        fixtures.assertNoPushLeakInLogs(Object.values(tokens)
            .filter((value): value is string => Boolean(value)));
        watch.assertStable('C2 end');
    } catch (error) {
        failure = error;
        throw error;
    } finally {
        await fixtures.cleanupIndependent([
            async () => { if (watcher) await watcher.close('C2-watcher'); },
            () => fixtures.restoreMembership(membership),
            () => fixtures.restoreUsers(users),
            () => fixtures.cleanupDiscussionFixtures(
                ids([apero?.aperoId, negativeApero?.aperoId]),
                photos([apero?.photoPath, negativeApero?.photoPath]), eventIds),
        ], failure);
    }
});

test('C3 — discussion transaction and no historical replay', async ({browser, request}) => {
    test.setTimeout(240_000);
    const baseURL = process.env.FLUIDITE_BASE_URL;
    assertReleaseIsolation(baseURL);
    // Real refusals run before any fixture mutation; the nominal guard is
    // revalidated on the untouched baseline before tokens and aperos.
    expect(fixtures.assertIsolationRefusals(baseURL)).toHaveLength(4);
    assertReleaseIsolation(baseURL);
    const n = nonce();
    const tokens: Record<string, string> = {
        [OWNER]: token(`c3-${n}-p`), [A]: token(`c3-${n}-a`),
        [B]: token(`c3-${n}-b`), [C]: token(`c3-${n}-c`),
    };
    const users = fixtures.snapshotUsers([OWNER, A, B, C]);
    const watch = fixtures.createConsumerWatch();
    const eventIds: string[] = [];
    let apero: AperoFixture | null = null;
    let contentionApero: AperoFixture | null = null;
    let failureApero: AperoFixture | null = null;
    let watcher: Watcher | null = null;
    let failure: unknown = null;
    try {
        fixtures.setPushTokens(tokens);
        apero = fixtures.createDiscussionApero(tmpLabel('E2E notify C3'), OWNER);
        contentionApero = fixtures.createDiscussionApero(tmpLabel('E2E notify C3 contention'), OWNER);
        failureApero = fixtures.createDiscussionApero(tmpLabel('E2E notify C3 fail'), OWNER);
        watcher = await fixtures.openWatcher(browser, request, WATCHER, baseURL);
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

        const contentionSeed = await fixtures.postComment(request, aSession, contentionApero, 'Précédent contention');
        eventIds.push(fixtures.eventForComment(contentionSeed.id).id);
        await fixtures.waitForEventDispatched(fixtures.eventForComment(contentionSeed.id).id);
        fixtures.setSinkScenario(tokens[OWNER], 'accepted', 4_500);
        fixtures.setSinkScenario(tokens[A], 'accepted', 4_500);
        const contention = await fixtures.postComment(request, bSession, contentionApero, 'Contention même event');
        const contentionEvent = fixtures.eventForComment(contention.id);
        eventIds.push(contentionEvent.id);
        await fixtures.waitForContention(contentionEvent.id, 45_000);
        const contentionFinal = await fixtures.waitForEventDispatched(contentionEvent.id, 60_000);
        await fixtures.waitForObservationSources(15_000);
        expect(contentionFinal.dispatched_at).not.toBeNull();
        expect(recipients(contentionFinal).sort()).toEqual([owner.id, a.id].sort());
        expect(completedIds(contentionFinal).sort()).toEqual([owner.id, a.id].sort());
        expect(rejectedReasons(contentionFinal)).toEqual({});
        const contentionRecords = fixtures.recordsForEvent(await fixtures.readSinkRecords(), contentionEvent.id);
        expect(contentionRecords).toHaveLength(2);
        expect(contentionRecords.filter((record) => record.token === tokens[OWNER])).toHaveLength(1);
        expect(contentionRecords.filter((record) => record.token === tokens[A])).toHaveLength(1);
        expect(new Set(contentionRecords.map((record) => record.token)))
            .toEqual(new Set([tokens[OWNER], tokens[A]]));
        await fixtures.waitForWsFrame(watcher.frames, (frame) => frame.type === 'PHOTO_COMMENT'
            && frame.action === 'CREATE' && frame.comment_id === contention.id);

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
            && frame.action === 'CREATE' && frame.beer_call_id === failureApero!.aperoId);

        const ownerFirst = await fixtures.postComment(request, ownerSession, failureApero, 'Premier propriétaire');
        const ownerEvent = fixtures.eventForComment(ownerFirst.id);
        eventIds.push(ownerEvent.id);
        await assertEventTokens(ownerEvent.id, []);
        expect(recipients(ownerEvent)).toEqual([]);

        fixtures.assertNoPrivateFields(watcher.frames, Object.values(tokens));
        watch.assertStable('C3 end');
    } catch (error) {
        failure = error;
        throw error;
    } finally {
        await fixtures.cleanupIndependent([
            async () => { if (watcher) await watcher.close('C3-watcher'); },
            () => fixtures.restoreUsers(users),
            () => fixtures.cleanupDiscussionFixtures(
                ids([apero?.aperoId, contentionApero?.aperoId, failureApero?.aperoId]),
                photos([apero?.photoPath, contentionApero?.photoPath, failureApero?.photoPath]), eventIds),
        ], failure);
    }
});
