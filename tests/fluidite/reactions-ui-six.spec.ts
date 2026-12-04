import {test, expect} from './base';
import {loginAs} from './contextTracker';
import * as fixtures from './reactionFixtures';

test('R5 - Piscine : six choix, legacy lisible et retirable, deeplink', async ({page, request}) => {
    test.setTimeout(180_000);
    const session = await loginAs(page, request, 'FluiditeDemo');
    const squadId = await fixtures.squadIdByInvite(request, session.accessToken, 'FLUID40');
    fixtures.seedLegacyOnReferenceApero(squadId, 'E2E excuse reactions');
    await page.goto(`/squad/${squadId}`);
    await expect(page.locator('canvas').first()).toBeVisible({timeout: 20_000});
    await page.getByRole('button', {name: /Mondes/}).first().click();
    await expect(page.getByRole('heading', {name: 'Les 3 Mondes'})).toBeVisible({timeout: 20_000});
    await page.locator('button[data-world-tab="piscine"]').click();
    const bubble = page.locator('[data-world-excuse]').first();
    await expect(bubble).toBeVisible({timeout: 30_000});
    await expect(page.locator('[aria-label*="Cul-Sec (ancien)"]').first()).toBeVisible({timeout: 20_000});

    await bubble.locator('button[aria-haspopup="dialog"]').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible({timeout: 10_000});
    await expect(dialog.locator('.reaction-choice')).toHaveCount(6);
    await dialog.getByRole('button', {name: /Gorge S/}).click();
    await expect(bubble.locator('button[aria-pressed="true"]').first()).toBeVisible({timeout: 15_000});

    await page.reload();
    await expect(page.locator('canvas').first()).toBeVisible({timeout: 20_000});
    await expect(page.getByRole('button', {name: /Mondes/}).first()).toBeVisible({timeout: 20_000});
});

test('R6 - chat : six icones, legacy lisible/retirable, selection persistee', async ({page, request}) => {
    test.setTimeout(180_000);
    const session = await loginAs(page, request, 'FluiditeDemo');
    const squadId = await fixtures.squadIdByInvite(request, session.accessToken, 'FLUID50');
    const actorId = fixtures.userId('FluiditeDemo');
    const authorId = fixtures.userId('FluiditeUser_2');
    const messageId = `e2e-r6-${Date.now().toString(36)}`;
    try {
        await fixtures.seedChatMessage(squadId, messageId, {
            authorId,
            authorUsername: 'FluiditeUser_2',
            text: 'E2E chat six icones',
            reactions: {[String(actorId)]: 'cul_sec', [String(authorId)]: 'tchin'},
        });
        await page.goto(`/squad/${squadId}/chat`);
        await expect(page.getByText('E2E chat six icones')).toBeVisible({timeout: 30_000});
        await expect(page.locator('button[aria-label*="Cul-Sec (ancien)"][aria-label*="retirer"]').first())
            .toBeVisible({timeout: 20_000});

        await page.getByRole('button', {name: 'Réagir'}).first().click();
        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible({timeout: 10_000});
        await expect(dialog.locator('.reaction-choice')).toHaveCount(6);
        await dialog.getByRole('button', {name: /Tchin/}).click();
        await expect(page.locator('button[aria-label*="Tchin"][aria-pressed="true"]').first())
            .toBeVisible({timeout: 15_000});
    } finally {
        await fixtures.clearChatMessage(squadId, messageId);
        fixtures.cleanupReactions({
            actorIds: [actorId], chatRefs: [fixtures.chatTargetRef(squadId, messageId)],
            excuseRefs: [], aperoIds: [],
        });
    }
});
