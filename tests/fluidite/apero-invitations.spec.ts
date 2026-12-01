import {test, expect, type Page} from './base';
import type {APIRequestContext} from '@playwright/test';
import {assertReleaseIsolation} from './releaseIsolation';
import {loginAs} from './contextTracker';
import * as fixtures from './notificationFixtures';

const OWNER = 'FluiditeDemo';
const SENDER = 'FluiditeUser_1';
const OTHER = 'FluiditeUser_2';
const NON_PARTICIPANT = 'FluiditeUser_3';
const SQUAD = 2;

function nonce(): string {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function requestPath(aperoId: number): string {
    return `/squads/${SQUAD}/beer-calls/bc_${aperoId}/invitations`;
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

test('I1 — invitation UI vers un compte sans squad, rechargement et quota partagé', async ({page, request}) => {
    test.setTimeout(180_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const target = `E2EInvite${n}`;
    const label = `E2E invitations ${n}`;
    const aperos: number[] = [];
    const users: string[] = [];
    try {
        const [targetRow] = fixtures.createInvitationUsers([target]);
        users.push(target);
        const {aperoId} = fixtures.setupInvitationApero({
            label, owner: OWNER, participants: [{username: SENDER, status: 'joined'}],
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
        expect(rows[0].recipient_id).toBe(targetRow.id);
        const senderToken = await fixtures.accessToken(request, SENDER);
        const shared = await postInvitation(request, senderToken, aperoId, targetRow.id);
        expect(shared.status()).toBe(200);
        const body = await shared.json() as {invitation_id: string; status: string};
        expect(body.invitation_id).toBe(rows[0].id);
        expect(body.status).toBe('already_requested');
    } finally {
        fixtures.cleanupInvitationFixtures(aperos, users);
    }
});

test('I2 — double clic et deux sessions : un seul slot et un seul événement', async ({page, request}) => {
    test.setTimeout(120_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const target = `E2EInviteRace${n}`;
    const label = `E2E invitations race ${n}`;
    const aperos: number[] = [];
    const users: string[] = [];
    let snapshot: fixtures.UserSnapshot[] = [];
    try {
        const [targetRow] = fixtures.createInvitationUsers([target]);
        users.push(target);
        snapshot = fixtures.snapshotUsers([target]);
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
        const statuses = responses.map((response) => response.status()).sort();
        expect(statuses).toEqual([200, 201]);
        const bodies = await Promise.all(responses.map((response) => response.json()));
        expect(new Set(bodies.map((body) => body.invitation_id)).size).toBe(1);
        expect(new Set(bodies.map((body) => body.created))).toEqual(new Set([true, false]));

        const rows = fixtures.invitationRows(aperoId);
        expect(rows).toHaveLength(1);
        expect(rows[0].window_index).toBe(0);
        const events = fixtures.invitationEventIds(aperoId);
        expect(events).toHaveLength(1);
        await fixtures.waitForRecords((records) => records.some((record) => record.event_id === rows[0].event_id), 30_000);
        const records = fixtures.recordsForEvent(await fixtures.readSinkRecords(), rows[0].event_id!);
        expect(records).toHaveLength(1);
        expect(records[0].token).toBe(inviteToken(n));
        void page;
    } finally {
        fixtures.restoreUsers(snapshot);
        fixtures.cleanupInvitationFixtures(aperos, users);
    }
});

test('I3 — fenêtres 2 h/4 h, expiration, programmé non démarré et repli historique', async ({request}) => {
    test.setTimeout(120_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const label = `E2E invitations windows ${n}`;
    const aperos: number[] = [];
    const users = [`E2EInviteW0${n}`, `E2EInviteW1${n}`, `E2EInviteW2${n}`];
    try {
        const created = fixtures.createInvitationUsers(users);
        const ownerToken = await fixtures.accessToken(request, OWNER);

        const window1 = fixtures.setupInvitationApero({
            label: `${label} 1`, owner: OWNER, startedOffsetSeconds: 2 * 3600 + 60,
        });
        aperos.push(window1.aperoId);
        const first = await postInvitation(request, ownerToken, window1.aperoId, created[0].id);
        expect(first.status()).toBe(201);
        const firstBody = await first.json() as {window_index: number; invitation_id: string};
        expect(firstBody.window_index).toBe(1);
        const second = await postInvitation(request, ownerToken, window1.aperoId, created[0].id);
        expect(second.status()).toBe(200);
        expect((await second.json() as {invitation_id: string}).invitation_id).toBe(firstBody.invitation_id);

        const expired = fixtures.setupInvitationApero({
            label: `${label} 2`, owner: OWNER, startedOffsetSeconds: 4 * 3600 + 120,
        });
        aperos.push(expired.aperoId);
        expect((await postInvitation(request, ownerToken, expired.aperoId, created[1].id)).status()).toBe(409);
        expect(fixtures.invitationRows(expired.aperoId)).toHaveLength(0);

        const scheduled = fixtures.setupInvitationApero({
            label: `${label} 3`, owner: OWNER, status: 'scheduled',
            startedOffsetSeconds: null, scheduledOffsetSeconds: 3600,
        });
        aperos.push(scheduled.aperoId);
        expect((await postInvitation(request, ownerToken, scheduled.aperoId, created[1].id)).status()).toBe(409);

        const historical = fixtures.setupInvitationApero({
            label: `${label} 4`, owner: OWNER, startedOffsetSeconds: null,
            scheduledOffsetSeconds: null, createdOffsetSeconds: 600,
        });
        aperos.push(historical.aperoId);
        const fallback = await postInvitation(request, ownerToken, historical.aperoId, created[2].id);
        expect(fallback.status()).toBe(201);
        expect((await fallback.json() as {window_index: number}).window_index).toBe(0);

        const scheduledResponse = await request.post(`/squads/${SQUAD}/scheduled-beer-calls/`, {
            headers: {Authorization: `Bearer ${ownerToken}`},
            data: {
                location_name: `${label} auto`,
                latitude: 48.8566,
                longitude: 2.3522,
                scheduled_for: new Date(Date.now() + 3600_000).toISOString(),
            },
        });
        expect(scheduledResponse.status()).toBe(200);
        const scheduledApero = await scheduledResponse.json() as {id: number};
        aperos.push(scheduledApero.id);
        fixtures.updateInvitationApero(scheduledApero.id, {
            startedOffsetSeconds: 0, scheduledOffsetSeconds: null, status: 'active',
        });
        expect((await postInvitation(request, ownerToken, scheduledApero.id, created[2].id)).status()).toBe(201);
        expect(fixtures.invitationRows(scheduledApero.id)).toHaveLength(1);
    } finally {
        fixtures.cleanupInvitationFixtures(aperos, users);
    }
});

test('I4 — permissions, payload strict, parsing bc et recherche bornée', async ({request}) => {
    test.setTimeout(120_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const prefix = `E2EInviteQ${n}`;
    const label = `E2E invitations perms ${n}`;
    const aperos: number[] = [];
    const users = Array.from({length: 21}, (_, index) => `${prefix}${String(index).padStart(2, '0')}`);
    try {
        const created = fixtures.createInvitationUsers(users);
        const target = created[0];
        const joinedTarget = created[1];
        const {aperoId} = fixtures.setupInvitationApero({
            label, owner: OWNER, participants: [{username: OTHER, status: 'joined'}],
        });
        aperos.push(aperoId);
        const ownerToken = await fixtures.accessToken(request, OWNER);
        const nonMemberToken = await fixtures.accessToken(request, NON_PARTICIPANT);
        const joinedId = fixtures.snapshotUsers([OTHER])[0].id;

        expect((await postInvitation(request, nonMemberToken, aperoId, target.id)).status()).toBe(403);
        expect((await postInvitation(request, ownerToken, aperoId, joinedId)).status()).toBe(409);

        const ownerRow = fixtures.snapshotUsers([OWNER])[0];
        expect((await postInvitation(request, ownerToken, aperoId, ownerRow.id)).status()).toBe(400);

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
            const response = await request.post(`/squads/${SQUAD}/beer-calls/${badId}/invitations`, {
                headers: {Authorization: `Bearer ${ownerToken}`}, data: {recipient_id: target.id},
            });
            expect(response.status()).toBe(422);
        }

        const search = async (q: string) => request.get(`${requestPath(aperoId)}/candidates`, {
            headers: {Authorization: `Bearer ${ownerToken}`}, params: {q},
        });
        expect((await search('ab')).status()).toBe(422);
        const matches = await search(prefix);
        expect(matches.status()).toBe(200);
        const payload = await matches.json() as {items: Array<Record<string, unknown>>};
        expect(payload.items).toHaveLength(20);
        for (const item of payload.items) {
            expect(Object.keys(item).sort()).toEqual([
                'can_invite', 'next_invitable_at', 'reason', 'user_id', 'username',
            ]);
        }
        const escaped = await search(`${prefix}%`);
        expect(escaped.status()).toBe(200);
        expect((await escaped.json() as {items: unknown[]}).items).toHaveLength(0);
        const trimmed = await search(`  ${prefix}  `);
        expect(trimmed.status()).toBe(200);
        expect((await trimmed.json() as {items: unknown[]}).items).toHaveLength(20);
        expect(joinedTarget.username.startsWith(prefix)).toBe(true);
    } finally {
        fixtures.cleanupInvitationFixtures(aperos, users);
    }
});

test('I5 — transport indisponible, reprise et cible qui rejoint sans droit privé', async ({page, request}) => {
    test.setTimeout(120_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const target = `E2EInviteRetry${n}`;
    const label = `E2E invitations retry ${n}`;
    const aperos: number[] = [];
    const users = [target];
    let snapshot: fixtures.UserSnapshot[] = [];
    try {
        const [targetRow] = fixtures.createInvitationUsers([target]);
        snapshot = fixtures.snapshotUsers([target]);
        fixtures.setPushTokens({[target]: inviteToken(`retry-${n}`)});
        const {aperoId} = fixtures.setupInvitationApero({label, owner: OWNER});
        aperos.push(aperoId);
        const ownerToken = await fixtures.accessToken(request, OWNER);

        fixtures.setSinkScenario(inviteToken(`retry-${n}`), 'pending_authorization');
        const created = await postInvitation(request, ownerToken, aperoId, targetRow.id);
        expect(created.status()).toBe(201);
        const rows = fixtures.invitationRows(aperoId);
        expect(rows).toHaveLength(1);
        const before = fixtures.invitationAccess(aperoId, target);
        expect(before).toEqual({squadMember: false, participant: null});

        fixtures.setSinkScenario(inviteToken(`retry-${n}`), 'accepted');
        fixtures.addInvitationParticipant(aperoId, target, 'joined');
        const dispatched = await fixtures.waitForEventDispatched(rows[0].event_id!, 60_000);
        const rejected = (dispatched.payload as {push_rejected?: Record<string, string>}).push_rejected ?? {};
        expect(rejected[String(targetRow.id)]).toBe('already_joined');
        const records = fixtures.recordsForEvent(await fixtures.readSinkRecords(), rows[0].event_id!);
        expect(records).toHaveLength(1);
        expect(fixtures.invitationRows(aperoId)).toHaveLength(1);
        void page;
    } finally {
        fixtures.restoreUsers(snapshot);
        fixtures.cleanupInvitationFixtures(aperos, users);
    }
});

test('I6 — clavier, réseau et expiration du créneau dans la modale', async ({page, request}) => {
    test.setTimeout(180_000);
    assertReleaseIsolation(process.env.FLUIDITE_BASE_URL);
    const n = nonce();
    const target = `E2EInviteKeys${n}`;
    const shortLabel = `E2E invitations expiry ${n}`;
    const longLabel = `E2E invitations online ${n}`;
    const aperos: number[] = [];
    const users = [target];
    try {
        fixtures.createInvitationUsers([target]);
        const short = fixtures.setupInvitationApero({
            label: shortLabel, owner: OWNER, startedOffsetSeconds: 4 * 3600 - 5,
        });
        aperos.push(short.aperoId);
        const long = fixtures.setupInvitationApero({label: longLabel, owner: OWNER});
        aperos.push(long.aperoId);

        await loginAs(page, request, OWNER);
        const {dialog, opener} = await openInvitationModal(page, shortLabel);
        const input = dialog.getByLabel('Rechercher un pseudo');
        await input.fill(target);
        await expect(dialog.getByRole('button', {name: 'Inviter'})).toBeVisible({timeout: 15_000});

        for (let index = 0; index < 6; index += 1) {
            await page.keyboard.press('Tab');
            const inside = await page.evaluate(() => {
                const panel = document.querySelector('[role="dialog"]');
                return panel ? panel.contains(document.activeElement) : false;
            });
            expect(inside).toBe(true);
        }
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden({timeout: 10_000});
        await expect(opener).toBeFocused();
        expect(await page.locator('footer video').count()).toBe(0);

        await opener.click();
        await expect(dialog.getByText('Cet apéro est terminé.')).toBeVisible({timeout: 10_000});

        const online = await openInvitationModal(page, longLabel);
        await online.dialog.getByRole('button', {name: 'Fermer'}).click();
        await page.context().setOffline(true);
        await online.opener.click();
        await online.dialog.getByLabel('Rechercher un pseudo').fill(target);
        await expect(online.dialog.getByRole('alert')).toContainText('Recherche indisponible', {timeout: 15_000});
        await page.context().setOffline(false);
        await online.dialog.getByLabel('Rechercher un pseudo').fill(`${target}x`);
        await expect(online.dialog.getByRole('alert')).toBeHidden({timeout: 15_000});
    } finally {
        await page.context().setOffline(false);
        fixtures.cleanupInvitationFixtures(aperos, users);
    }
});
