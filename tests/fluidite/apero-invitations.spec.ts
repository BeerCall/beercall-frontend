import {test, expect, type Page} from './base';
import type {APIRequestContext} from '@playwright/test';
import {assertReleaseIsolation} from './releaseIsolation';
import {loginAs} from './contextTracker';
import * as fixtures from './notificationFixtures';

const OWNER = 'FluiditeDemo';
const SENDER = 'FluiditeUser_1';
const OTHER = 'FluiditeUser_2';
const NON_PARTICIPANT = 'FluiditeUser_3';
const DECLINED = 'FluiditeUser_4';
const NO_TOKEN = 'FluiditeUser_5';
const SQUAD = 2;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=', 'base64');

function nonce(): string {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function requestPath(aperoId: number): string {
    return `/api/squads/${SQUAD}/beer-calls/bc_${aperoId}/invitations`;
}

function inviteToken(name: string): string {
    return `e2e-notification-invite-${name}`;
}

function postInvitation(request: APIRequestContext, token: string, aperoId: number,
    recipientId: number) {
    return request.post(requestPath(aperoId), {
        headers: {Authorization: `Bearer ${token}`},
        data: {recipient_id: recipientId},
    });
}

async function startScheduled(request: APIRequestContext, token: string, aperoId: number) {
    return request.post(`/api/squads/${SQUAD}/beer-calls/bc_${aperoId}/start/`, {
        headers: {Authorization: `Bearer ${token}`},
        multipart: {
            latitude: '10.0', longitude: '10.0',
            file: {name: 'e2e.png', mimeType: 'image/png', buffer: PNG},
        },
    });
}

async function joinBeerCall(request: APIRequestContext, token: string, aperoId: number) {
    return request.post(`/api/squads/${SQUAD}/beer-calls/bc_${aperoId}/join/`, {
        headers: {Authorization: `Bearer ${token}`},
        multipart: {
            lat: '48.8566', lon: '2.3522',
            file: {name: 'e2e.png', mimeType: 'image/png', buffer: PNG},
        },
    });
}

async function openInvitationModal(page: Page, label: string) {
    await page.goto('/squad/2');
    await page.locator('[data-bottom-nav]').first().waitFor({timeout: 30_000});
    const card = page.locator('div').filter({hasText: label})
        .filter({has: page.getByRole('button', {name: 'Inviter à cet apéro'})}).last();
    await expect(card).toBeVisible({timeout: 30_000});
    const opener = card.getByRole('button', {name: 'Inviter à cet apéro'});
    await opener.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible({timeout: 10_000});
    return {dialog, opener};
}

function completedIds(event: fixtures.EventRecord): number[] {
    const value = fixtures.payloadField<unknown>(event, 'push_completed');
    return Array.isArray(value) ? value.filter((item): item is number => typeof item === 'number') : [];
}

function rejectedReasons(event: fixtures.EventRecord): Record<string, string> {
    const value = fixtures.payloadField<unknown>(event, 'push_rejected');
    return value && typeof value === 'object' ? value as Record<string, string> : {};
}

async function cleanupAll(aperos: number[], users: string[],
    userStates: fixtures.InvitationUserState[] = []): Promise<void> {
    const uploads = fixtures.invitationUploadPaths(aperos);
    await fixtures.cleanupIndependent([
        () => fixtures.restoreInvitationUsers(userStates),
        () => fixtures.cleanupInvitationFixtures(aperos, users),
        () => fixtures.removeInvitationUploads(uploads),
    ], null);
}

test('I1 — UI cross-squad, DECLINED invitable, rechargement et quota partagé', async ({page, request}) => {
    test.setTimeout(180_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const target = `E2EInvite${n}`;
    const label = `E2E invitations ${n}`;
    const aperos: number[] = [];
    const users: string[] = [target];
    try {
        const [targetRow] = fixtures.createInvitationUsers([target]);
        const declined = fixtures.snapshotUsers([DECLINED])[0];
        const {aperoId} = fixtures.setupInvitationApero({
            label, owner: OWNER,
            participants: [{username: SENDER, status: 'joined'}, {username: DECLINED, status: 'declined'}],
        });
        aperos.push(aperoId);

        await loginAs(page, request, OWNER);
        const {dialog, opener} = await openInvitationModal(page, label);
        await dialog.getByLabel('Rechercher un pseudo').fill(target);
        const row = dialog.locator('div').filter({hasText: target}).last();
        await expect(row.getByRole('button', {name: 'Inviter'})).toBeEnabled({timeout: 15_000});
        await row.getByRole('button', {name: 'Inviter'}).click();
        await expect(dialog.getByText('Invitation enregistrée')).toBeVisible({timeout: 15_000});
        await dialog.getByRole('button', {name: 'Fermer'}).click();
        await expect(opener).toBeFocused();

        await page.reload();
        const reopened = await openInvitationModal(page, label);
        await reopened.dialog.getByLabel('Rechercher un pseudo').fill(target);
        const reloadedRow = reopened.dialog.locator('div').filter({hasText: target}).last();
        await expect(reloadedRow.getByRole('button', {name: /Déjà invité/})).toBeDisabled({timeout: 15_000});
        await reopened.dialog.getByRole('button', {name: 'Fermer'}).click();

        const rows = fixtures.invitationRows(aperoId);
        expect(rows).toHaveLength(1);
        const ownerToken = await fixtures.accessToken(request, OWNER);
        const shared = await postInvitation(request, ownerToken, aperoId, targetRow.id);
        expect(shared.status()).toBe(200);
        const body = await shared.json() as {invitation_id: string};
        expect(body.invitation_id).toBe(rows[0].id);

        expect((await postInvitation(request, ownerToken, aperoId, declined.id)).status()).toBe(201);
        expect(fixtures.invitationRows(aperoId)).toHaveLength(2);

        const targetToken = await fixtures.accessToken(request, target);
        expect((await request.get(`/api/squads/${SQUAD}`, {
            headers: {Authorization: `Bearer ${targetToken}`},
        })).status()).toBe(403);
        expect(fixtures.invitationAccess(aperoId, target)).toEqual({squadMember: false, participant: null});
    } finally {
        await cleanupAll(aperos, users);
    }
});

test('I2 — double clic et deux sessions : un seul slot et un seul événement', async ({request}) => {
    test.setTimeout(120_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const target = `E2EInviteRace${n}`;
    const label = `E2E invitations race ${n}`;
    const aperos: number[] = [];
    const users = [target];
    let snapshot: fixtures.InvitationUserState[] = [];
    try {
        const [targetRow] = fixtures.createInvitationUsers([target]);
        snapshot = fixtures.snapshotInvitationUsers([target]);
        fixtures.setPushTokens({[target]: inviteToken(n)});
        const {aperoId} = fixtures.setupInvitationApero({
            label, owner: OWNER, participants: [{username: SENDER, status: 'joined'}],
        });
        aperos.push(aperoId);

        const ownerToken = await fixtures.accessToken(request, OWNER);
        const senderToken = await fixtures.accessToken(request, SENDER);
        const responses = await Promise.all([
            postInvitation(request, ownerToken, aperoId, targetRow.id),
            postInvitation(request, senderToken, aperoId, targetRow.id),
        ]);
        expect(responses.map((response) => response.status()).sort()).toEqual([200, 201]);
        const bodies = await Promise.all(responses.map((response) => response.json()));
        expect(new Set(bodies.map((body) => body.invitation_id)).size).toBe(1);
        expect(new Set(bodies.map((body) => body.created))).toEqual(new Set([true, false]));

        const rows = fixtures.invitationRows(aperoId);
        expect(rows).toHaveLength(1);
        expect(rows[0].window_index).toBe(0);
        expect(fixtures.invitationEventIds(aperoId)).toHaveLength(1);
        await fixtures.waitForRecords((records) => records.some((record) => record.event_id === rows[0].event_id), 30_000);
        const records = fixtures.recordsForEvent(await fixtures.readSinkRecords(), rows[0].event_id!);
        expect(records).toHaveLength(1);
        expect(records[0].token).toBe(inviteToken(n));
    } finally {
        await cleanupAll(aperos, users, snapshot);
    }
});

test('I3 — deux créneaux du même couple, expiration, démarrage réel et repli historique', async ({request}) => {
    test.setTimeout(150_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const label = `E2E invitations windows ${n}`;
    const aperos: number[] = [];
    const users = [`E2EInviteW0${n}`, `E2EInviteW1${n}`];
    const ownerState = fixtures.snapshotInvitationUsers([OWNER]);
    try {
        const created = fixtures.createInvitationUsers(users);
        const ownerToken = await fixtures.accessToken(request, OWNER);

        const crossing = fixtures.setupInvitationApero({
            label: `${label} crossing`, owner: OWNER, startedOffsetSeconds: 2 * 3600 - 8,
        });
        aperos.push(crossing.aperoId);
        const window0 = await postInvitation(request, ownerToken, crossing.aperoId, created[0].id);
        expect(window0.status()).toBe(201);
        const window0Body = await window0.json() as {invitation_id: string; window_index: number};
        expect(window0Body.window_index).toBe(0);
        await new Promise((resolve) => setTimeout(resolve, 10_000));
        const window1 = await postInvitation(request, ownerToken, crossing.aperoId, created[0].id);
        expect(window1.status()).toBe(201);
        const window1Body = await window1.json() as {invitation_id: string; window_index: number};
        expect(window1Body.window_index).toBe(1);
        expect(window1Body.invitation_id).not.toBe(window0Body.invitation_id);
        const third = await postInvitation(request, ownerToken, crossing.aperoId, created[0].id);
        expect(third.status()).toBe(200);
        expect((await third.json() as {invitation_id: string}).invitation_id).toBe(window1Body.invitation_id);
        const crossingRows = fixtures.invitationRows(crossing.aperoId);
        expect(crossingRows).toHaveLength(2);
        expect(crossingRows.map((row) => row.window_index).sort()).toEqual([0, 1]);

        const expired = fixtures.setupInvitationApero({
            label: `${label} expired`, owner: OWNER, startedOffsetSeconds: 4 * 3600 + 120,
        });
        aperos.push(expired.aperoId);
        expect((await postInvitation(request, ownerToken, expired.aperoId, created[1].id)).status()).toBe(409);

        const scheduledResponse = await request.post(`/api/squads/${SQUAD}/scheduled-beer-calls/`, {
            headers: {Authorization: `Bearer ${ownerToken}`},
            data: {
                location_name: `${label} scheduled`, latitude: 10.0, longitude: 10.0,
                scheduled_for: new Date(Date.now() + 3600_000).toISOString(),
            },
        });
        expect(scheduledResponse.status()).toBe(200);
        const scheduled = await scheduledResponse.json() as {id: number};
        aperos.push(scheduled.id);
        expect(fixtures.invitationRows(scheduled.id)).toHaveLength(0);
        // NF-02 : l'expéditeur doit être JOINED ; le créateur d'un programmé ne
        // l'est qu'au démarrage réel, donc la permission (403) précède la fenêtre.
        expect((await postInvitation(request, ownerToken, scheduled.id, created[0].id)).status()).toBe(403);
        const started = await startScheduled(request, ownerToken, scheduled.id);
        expect(started.status()).toBe(200);
        expect(fixtures.invitationRows(scheduled.id)).toHaveLength(0);
        expect((await postInvitation(request, ownerToken, scheduled.id, created[0].id)).status()).toBe(201);
        expect(fixtures.invitationRows(scheduled.id)).toHaveLength(1);

        const historical = fixtures.setupInvitationApero({
            label: `${label} historical`, owner: OWNER, startedOffsetSeconds: null,
            scheduledOffsetSeconds: null, createdOffsetSeconds: 600,
        });
        aperos.push(historical.aperoId);
        const fallback = await postInvitation(request, ownerToken, historical.aperoId, created[1].id);
        expect(fallback.status()).toBe(201);
        expect((await fallback.json() as {window_index: number}).window_index).toBe(0);
    } finally {
        await cleanupAll(aperos, users, ownerState);
    }
});

test('I4 — permissions, payload strict, parsing bc, recherche et accès privé refusé', async ({request}) => {
    test.setTimeout(150_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const prefix = `E2EInviteQ${n}`;
    const label = `E2E invitations perms ${n}`;
    const aperos: number[] = [];
    const users = Array.from({length: 21}, (_, index) => `${prefix}${String(index).padStart(2, '0')}`);
    try {
        const created = fixtures.createInvitationUsers(users);
        const target = created[0];
        const {aperoId} = fixtures.setupInvitationApero({
            label, owner: OWNER, participants: [{username: OTHER, status: 'joined'}],
        });
        aperos.push(aperoId);
        const ownerToken = await fixtures.accessToken(request, OWNER);
        const nonMemberToken = await fixtures.accessToken(request, NON_PARTICIPANT);
        const joinedId = fixtures.snapshotUsers([OTHER])[0].id;
        const ownerId = fixtures.snapshotUsers([OWNER])[0].id;

        expect((await postInvitation(request, nonMemberToken, aperoId, target.id)).status()).toBe(403);
        expect((await postInvitation(request, ownerToken, aperoId, joinedId)).status()).toBe(409);
        expect((await postInvitation(request, ownerToken, aperoId, ownerId)).status()).toBe(400);

        const strictBodies = [
            {recipient_id: target.id, extra: true},
            {recipient_id: 0},
            {recipient_id: String(target.id)},
            {recipient_id: true},
        ];
        for (const body of strictBodies) {
            const response = await request.post(requestPath(aperoId), {
                headers: {Authorization: `Bearer ${ownerToken}`}, data: body,
            });
            expect(response.status()).toBe(422);
        }
        for (const badId of ['bc_abc', 'bc_0', 'bc_01']) {
            const response = await request.post(`/api/squads/${SQUAD}/beer-calls/${badId}/invitations`, {
                headers: {Authorization: `Bearer ${ownerToken}`}, data: {recipient_id: target.id},
            });
            expect(response.status()).toBe(422);
        }

        const search = async (q: string) => request.get(`${requestPath(aperoId)}/candidates`, {
            headers: {Authorization: `Bearer ${ownerToken}`}, params: {q},
        });
        const short = await search('ab');
        expect(short.status()).toBe(200);
        const shortPayload = await short.json() as {items: Array<Record<string, unknown>>; next_offset: number | null};
        expect(shortPayload.items.length).toBeLessThanOrEqual(20);
        expect((await search('x'.repeat(33))).status()).toBe(422);
        const matches = await search(prefix);
        expect(matches.status()).toBe(200);
        const payload = await matches.json() as {items: Array<Record<string, unknown>>; next_offset: number | null};
        expect(payload.items).toHaveLength(20);
        expect(payload.next_offset).toBe(20);
        for (const item of payload.items) {
            expect(Object.keys(item).sort()).toEqual([
                'can_invite', 'next_invitable_at', 'reason', 'user_id', 'username',
            ]);
        }
        expect((await (await search(`${prefix}%`)).json() as {items: unknown[]}).items).toHaveLength(0);
        expect((await (await search(`  ${prefix}  `)).json() as {items: unknown[]}).items).toHaveLength(20);

        expect((await postInvitation(request, ownerToken, aperoId, target.id)).status()).toBe(201);
        const targetToken = await fixtures.accessToken(request, target.username);
        for (const endpoint of ['', '/member-locations']) {
            const denied = await request.get(`/api/squads/${SQUAD}${endpoint}`, {
                headers: {Authorization: `Bearer ${targetToken}`},
            });
            expect(denied.status()).toBe(403);
        }
        expect(fixtures.invitationAccess(aperoId, target.username)).toEqual({squadMember: false, participant: null});
    } finally {
        await cleanupAll(aperos, users);
    }
});

test('I5 — transport pending/reprise, cible rejointe et aucun droit privé', async ({request}) => {
    test.setTimeout(150_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const target = `E2EInviteRetry${n}`;
    const aperos: number[] = [];
    const users = [target];
    let snapshot: fixtures.InvitationUserState[] = [];
    try {
        const [targetRow] = fixtures.createInvitationUsers([target]);
        snapshot = fixtures.snapshotInvitationUsers([target, OTHER, NO_TOKEN]);
        fixtures.setPushTokens({[target]: inviteToken(`retry-${n}`), [OTHER]: inviteToken(`join-${n}`), [NO_TOKEN]: null});
        const ownerToken = await fixtures.accessToken(request, OWNER);

        const successApero = fixtures.setupInvitationApero({label: `E2E retry ${n}`, owner: OWNER});
        aperos.push(successApero.aperoId);
        fixtures.setSinkScenario(inviteToken(`retry-${n}`), 'pending_authorization');
        expect((await postInvitation(request, ownerToken, successApero.aperoId, targetRow.id)).status()).toBe(201);
        const successEvent = fixtures.invitationRows(successApero.aperoId)[0].event_id!;
        await fixtures.waitForRecords((records) => records.some((record) => record.event_id === successEvent), 30_000);
        expect(fixtures.eventForId(successEvent).dispatched_at).toBeNull();
        fixtures.setSinkScenario(inviteToken(`retry-${n}`), 'accepted');
        const successFinal = await fixtures.waitForEventDispatched(successEvent, 60_000);
        expect(completedIds(successFinal)).toEqual([targetRow.id]);
        expect(fixtures.invitationRows(successApero.aperoId)).toHaveLength(1);
        expect(fixtures.invitationEventIds(successApero.aperoId)).toHaveLength(1);
        const successRecords = fixtures.recordsForEvent(await fixtures.readSinkRecords(), successEvent);
        expect(successRecords.length).toBeGreaterThanOrEqual(1);
        expect(successRecords.every((record) => record.token === inviteToken(`retry-${n}`))).toBe(true);

        const joinApero = fixtures.setupInvitationApero({label: `E2E join ${n}`, owner: OWNER});
        aperos.push(joinApero.aperoId);
        const otherId = fixtures.snapshotUsers([OTHER])[0].id;
        fixtures.setSinkScenario(inviteToken(`join-${n}`), 'pending_authorization');
        expect((await postInvitation(request, ownerToken, joinApero.aperoId, otherId)).status()).toBe(201);
        const joinEvent = fixtures.invitationRows(joinApero.aperoId)[0].event_id!;
        await fixtures.waitForRecords((records) => records.some((record) => record.event_id === joinEvent), 30_000);
        expect(fixtures.eventForId(joinEvent).dispatched_at).toBeNull();
        const otherToken = await fixtures.accessToken(request, OTHER);
        expect((await joinBeerCall(request, otherToken, joinApero.aperoId)).status()).toBe(200);
        fixtures.setSinkScenario(inviteToken(`join-${n}`), 'accepted');
        const joinFinal = await fixtures.waitForEventDispatched(joinEvent, 60_000);
        expect(rejectedReasons(joinFinal)[String(otherId)]).toBe('already_joined');
        expect(completedIds(joinFinal)).toEqual([]);
        const joinRecords = fixtures.recordsForEvent(await fixtures.readSinkRecords(), joinEvent);
        expect(joinRecords.every((record) => record.token === inviteToken(`join-${n}`))).toBe(true);
        await new Promise((resolve) => setTimeout(resolve, 500));
        const stableJoinRecords = fixtures.recordsForEvent(await fixtures.readSinkRecords(), joinEvent);
        expect(stableJoinRecords.length).toBe(joinRecords.length);
        expect(fixtures.invitationRows(joinApero.aperoId)).toHaveLength(1);

        const noTokenApero = fixtures.setupInvitationApero({label: `E2E no token ${n}`, owner: OWNER});
        aperos.push(noTokenApero.aperoId);
        const noTokenId = fixtures.snapshotUsers([NO_TOKEN])[0].id;
        expect((await postInvitation(request, ownerToken, noTokenApero.aperoId, noTokenId)).status()).toBe(201);
        const noTokenEvent = fixtures.invitationRows(noTokenApero.aperoId)[0].event_id!;
        const noTokenFinal = await fixtures.waitForEventDispatched(noTokenEvent, 60_000);
        expect(rejectedReasons(noTokenFinal)[String(noTokenId)]).toBe('no_token');
        expect(fixtures.recordsForEvent(await fixtures.readSinkRecords(), noTokenEvent)).toHaveLength(0);

        expect(fixtures.invitationAccess(successApero.aperoId, target)).toEqual({squadMember: false, participant: null});
    } finally {
        await cleanupAll(aperos, users, snapshot);
    }
});

test('I6 — clavier, réseau, bascule de créneau et expiration dans la modale', async ({page, request}) => {
    test.setTimeout(180_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const target = `E2EInviteKeys${n}`;
    const otherTarget = `E2EInviteKeysB${n}`;
    const longLabel = `E2E invitations online ${n}`;
    const crossingLabel = `E2E invitations crossing ${n}`;
    const expiryLabel = `E2E invitations expiry ${n}`;
    const aperos: number[] = [];
    const users = [target, otherTarget];
    try {
        const created = fixtures.createInvitationUsers(users);
        const long = fixtures.setupInvitationApero({label: longLabel, owner: OWNER});
        aperos.push(long.aperoId);
        const crossing = fixtures.setupInvitationApero({label: crossingLabel, owner: OWNER});
        aperos.push(crossing.aperoId);
        const expiry = fixtures.setupInvitationApero({label: expiryLabel, owner: OWNER});
        aperos.push(expiry.aperoId);
        const ownerToken = await fixtures.accessToken(request, OWNER);

        await loginAs(page, request, OWNER);
        const {dialog, opener} = await openInvitationModal(page, longLabel);
        await dialog.getByLabel('Rechercher un pseudo').fill(target);
        const candidateButton = dialog.getByText(target, {exact: true}).locator('..').getByRole('button', {name: 'Inviter'});
        await expect(candidateButton).toBeVisible({timeout: 15_000});
        for (let index = 0; index < 6; index += 1) {
            await page.keyboard.press('Tab');
            const focus = await dialog.evaluate((panel) => {
                const active = document.activeElement as HTMLElement | null;
                return {
                    inside: panel.contains(active),
                    tag: active?.tagName ?? 'null',
                    label: active?.getAttribute('aria-label') ?? active?.textContent?.trim().slice(0, 40) ?? '',
                    dialogs: document.querySelectorAll('[role="dialog"]').length,
                };
            });
            expect(focus.inside, JSON.stringify(focus)).toBe(true);
        }
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden({timeout: 10_000});
        await expect(opener).toBeFocused();
        expect(await page.locator('footer video').count()).toBe(0);

        const online = await openInvitationModal(page, longLabel);
        await page.context().setOffline(true);
        await online.dialog.getByLabel('Rechercher un pseudo').fill(otherTarget);
        await expect(online.dialog.getByRole('alert')).toContainText('Réseau indisponible', {timeout: 15_000});
        await page.context().setOffline(false);
        await online.dialog.getByLabel('Rechercher un pseudo').fill(target);
        const onlineRow = online.dialog.locator('div').filter({hasText: target}).last();
        await expect(onlineRow.getByRole('button', {name: 'Inviter'})).toBeEnabled({timeout: 20_000});
        await onlineRow.getByRole('button', {name: 'Inviter'}).click();
        await expect(online.dialog.getByText('Invitation enregistrée')).toBeVisible({timeout: 15_000});
        await online.dialog.getByRole('button', {name: 'Fermer'}).click();

        // Armer le créneau seulement après les parcours froids précédents.
        fixtures.updateInvitationApero(crossing.aperoId, {startedOffsetSeconds: 2 * 3600 - 20});
        const crossingCandidates = await request.get(`${requestPath(crossing.aperoId)}/candidates`, {
            headers: {Authorization: `Bearer ${ownerToken}`}, params: {q: target},
        });
        expect(crossingCandidates.status()).toBe(200);
        const crossingPayload = await crossingCandidates.json() as {
            window_index: number; window_ends_at: string;
        };
        expect(crossingPayload.window_index).toBe(0);
        expect(Date.parse(crossingPayload.window_ends_at) - Date.now()).toBeGreaterThan(8_000);
        expect((await postInvitation(request, ownerToken, crossing.aperoId, created[0].id)).status()).toBe(201);
        const crossingModal = await openInvitationModal(page, crossingLabel);
        await crossingModal.dialog.getByLabel('Rechercher un pseudo').fill(target);
        const crossingRow = crossingModal.dialog.locator('div').filter({hasText: target}).last();
        await expect(crossingRow.getByRole('button', {name: /Déjà invité/})).toBeDisabled({timeout: 15_000});
        await expect(crossingRow.getByRole('button', {name: 'Inviter'})).toBeEnabled({timeout: 25_000});
        await crossingRow.getByRole('button', {name: 'Inviter'}).click();
        await expect(crossingModal.dialog.getByText('Invitation enregistrée')).toBeVisible({timeout: 15_000});
        expect(fixtures.invitationRows(crossing.aperoId)).toHaveLength(2);
        await crossingModal.dialog.getByRole('button', {name: 'Fermer'}).click();

        fixtures.updateInvitationApero(expiry.aperoId, {startedOffsetSeconds: 4 * 3600 - 20});
        const expiryCandidates = await request.get(`${requestPath(expiry.aperoId)}/candidates`, {
            headers: {Authorization: `Bearer ${ownerToken}`}, params: {q: target},
        });
        expect(expiryCandidates.status()).toBe(200);
        const expiryPayload = await expiryCandidates.json() as {apero_expires_at: string};
        expect(Date.parse(expiryPayload.apero_expires_at) - Date.now()).toBeGreaterThan(8_000);
        const expiryModal = await openInvitationModal(page, expiryLabel);
        await expiryModal.dialog.getByLabel('Rechercher un pseudo').fill(target);
        await expect(expiryModal.dialog.getByText('Cet apéro est terminé.')).toBeVisible({timeout: 25_000});
        await expect(expiryModal.dialog.getByRole('button', {name: 'Inviter'})).toHaveCount(0);
    } finally {
        await page.context().setOffline(false);
        await cleanupAll(aperos, users);
    }
});
