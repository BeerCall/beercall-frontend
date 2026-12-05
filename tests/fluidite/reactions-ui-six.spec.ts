import {test, expect} from './base';
import {loginAs} from './contextTracker';
import * as fixtures from './reactionFixtures';

test('R5 - Piscine : six choix, legacy lisible et retirable, deeplink', async ({page, request}) => {
    test.setTimeout(180_000);
    const session = await loginAs(page, request, 'FluiditeDemo');
    const squadId = await fixtures.squadIdByInvite(request, session.accessToken, 'FLUID40');
    const seeded = fixtures.seedLegacyOnReferenceApero(squadId, 'E2E excuse reactions');
    try {
        await page.goto(`/squad/${squadId}`);
        await expect(page.locator('canvas').first()).toBeVisible({timeout: 20_000});
        await page.getByRole('button', {name: /Mondes/}).first().click();
        await expect(page.getByRole('heading', {name: 'Les 3 Mondes'})).toBeVisible({timeout: 20_000});
        await page.locator('button[data-world-tab="piscine"]').click();
        // Plusieurs participants peuvent partager le même texte d'excuse :
        // la bulle est identifiée par la puce du pseudo, comparée sur son texte
        // EXACT. Ne pas filtrer sur le texte concaténé de la bulle : après un
        // changement de réaction, le compteur (« 1 ») colle au pseudo
        // (« ...FluiditeUser_101 ») et invaliderait un lookahead (?!\d).
        const usernameChip = page.getByText(seeded.username, {exact: true});
        const bubble = page.locator('[data-world-excuse]').filter({has: usernameChip});
        await expect(bubble).toHaveCount(1, {timeout: 30_000});
        await expect(bubble).toBeVisible();
        await expect(bubble.getByText(seeded.excuse, {exact: true})).toBeVisible({timeout: 20_000});
        await expect(bubble.locator('[aria-label*="Cul-Sec (ancien)"]')).toBeVisible({timeout: 20_000});

        // Activation clavier : les bulles de la scène peuvent se chevaucher.
        const trigger = bubble.locator('button[aria-haspopup="dialog"]');
        await trigger.focus();
        await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible({timeout: 10_000});
        await expect(dialog.locator('.reaction-choice')).toHaveCount(6);
        await dialog.getByRole('button', {name: /Gorge S/}).focus();
        await page.keyboard.press('Enter');
        // Vérifie le choix réellement appliqué, pas seulement « une » réaction
        // encore pressée (l'ancienne Cul-Sec reste pressée le temps du refetch).
        await expect(bubble.locator('button[aria-pressed="true"][aria-label^="Gorge S"]'))
            .toBeVisible({timeout: 15_000});
    } finally {
        fixtures.removeExcuseReaction(seeded.participantId, seeded.reactorId);
    }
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
        const message = page.getByText('E2E chat six icones');
        await expect(message).toBeVisible({timeout: 30_000});
        await expect(page.locator('button[aria-label*="Cul-Sec (ancien)"][aria-label*="retirer"]').first())
            .toBeVisible({timeout: 20_000});
        const trigger = message.locator('xpath=ancestor::div[.//button[@aria-haspopup="dialog"]][1]')
            .locator('button[aria-haspopup="dialog"]');
        await trigger.focus();
        await page.keyboard.press('Enter');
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
