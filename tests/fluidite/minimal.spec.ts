import { test, expect } from './base';

test('minimal test', async ({ page }) => {
    await page.goto('/');
    expect(await page.title()).toBeDefined();

    // Barre d'état iOS 26/27 : aucune balise apple-mobile-web-app-* (avec elles,
    // iOS dépolit le haut de la PWA, WebKit 301994) ; la bande fixe
    // #ios-status-tint et theme-color prennent la couleur de la page affichée.
    // Hors PWA iOS installée (ici Chromium), la bande et le calque restent masqués.
    await page.goto('/login');
    await expect(page.locator('meta[name^="apple-mobile-web-app-"]')).toHaveCount(0);
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
    const strip = page.locator('#ios-status-tint');
    await expect(strip).toHaveCSS('display', 'none');
    await expect(page.locator('#ios-safe-zone')).toHaveCSS('display', 'none');
    await expect(strip).toHaveCSS('position', 'fixed');
    await expect(strip).toHaveCSS('top', '0px');
    await expect(strip).toHaveCSS('height', '11px');
    await expect(strip).toHaveCSS('pointer-events', 'none');
    await expect(strip).toHaveCSS('background-color', 'rgb(248, 250, 252)');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f8fafc');
});
