import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// 1. Validation stricte du BaseURL : loopback uniquement (CHAL-01 / C03)
const rawBaseUrl = process.env.FLUIDITE_BASE_URL || 'http://127.0.0.1:5180';
let parsedUrl: URL;
try {
    parsedUrl = new URL(rawBaseUrl);
} catch {
    throw new Error(`[playwright.fluidite] FLUIDITE_BASE_URL invalide : "${rawBaseUrl}"`);
}

const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
if (!ALLOWED_HOSTS.has(parsedUrl.hostname)) {
    throw new Error(
        `[playwright.fluidite] Hôte interdit : "${parsedUrl.hostname}". ` +
        `Seules les adresses de loopback locales sont autorisées pour la recette C03.`
    );
}

// 2. Répertoire des rapports et artefacts
const runDir = process.env.FLUIDITE_RUN_DIR
    ? path.resolve(process.env.FLUIDITE_RUN_DIR)
    : path.resolve(HERE, '../../.opencode/plan/beercall/runs/C03');

export default defineConfig({
    testDir: './tests/fluidite',
    testMatch: '**/*.spec.ts',
    fullyParallel: false,
    workers: 1,
    retries: 0,
    globalTimeout: 15 * 60_000,
    timeout: 90_000,
    expect: {
        timeout: 15_000,
    },
    outputDir: path.join(runDir, 'artifacts'),
    reporter: [
        ['list'],
        ['json', { outputFile: path.join(runDir, 'report.json') }],
        ['html', { outputFolder: path.join(runDir, 'html-report'), open: 'never' }],
    ],
    use: {
        baseURL: parsedUrl.origin,
        ignoreHTTPSErrors: true,
        viewport: { width: 428, height: 727 },
        // Keep the same mobile CSS viewport and interactions without rendering
        // nine physical pixels per CSS pixel on the qualification PC.
        deviceScaleFactor: 1,
        hasTouch: true,
        isMobile: true,
        locale: 'fr-FR',
        timezoneId: 'Europe/Paris',
        geolocation: { latitude: 48.8566, longitude: 2.3522 },
        permissions: ['geolocation', 'camera'],
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure',
        video: 'off',
        launchOptions: {
            args: [
                '--disable-web-security',
                '--ignore-certificate-errors',
                '--no-sandbox',
                '--disable-dev-shm-usage',
                '--use-fake-device-for-media-stream',
                '--use-fake-ui-for-media-stream',
            ],
        },
    },
});
