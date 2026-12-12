/**
 * Récap annuel — parcours E2E réels (lot E1, plan §7 et §13).
 *
 * iPhone 428×727 (config fluidite), fixtures PostgreSQL antidatées sur N−1,
 * horloge pilotée par `page.clock` pour les règles d'ouverture. Chaque test
 * crée et purge ses propres fixtures : aucune dépendance à l'ordre.
 */
import {test, expect} from './base';
import type {BrowserContext} from '@playwright/test';
import {loginAs} from './contextTracker';
import {
    createRecapFixture,
    purgeRecapFixture,
    RECAP_PASSWORD,
    RECAP_USERS,
} from './recapApiFixtures';
import {
    advanceTo,
    createBoutiqueOnlySquad,
    decemberInstant,
    expectIntro,
    fetchPersonal,
    formatDateOnly,
    formatDateOnlyWithWeekday,
    offSeasonInstant,
    parisYear,
    pausePlayback,
    recapDialog,
    recapYear,
    removePendingReveals,
    storyHeading,
} from './recapUiFixtures';

test('Récap — entrées, valeurs des stories et carte finale', async ({page, request}) => {
    const year = recapYear();
    // Hors période (mars) : seule l'entrée Profil existe.
    await page.clock.setFixedTime(offSeasonInstant());
    const fixture = createRecapFixture(year);
    removePendingReveals();
    try {
        const session = await loginAs(page, request, RECAP_USERS.alpha, RECAP_PASSWORD);
        const personal = await fetchPersonal(request, session.accessToken, year);

        // Hors période : la carte de squad n'affiche aucune entrée récap. On
        // attend la carte d'identité (squad chargée) ET le profil, dont dépend
        // la condition d'affichage, avant de conclure à l'absence.
        const profileLoaded = page.waitForResponse((response) =>
            response.url().includes('/api/auth/profile/'),
        );
        await page.goto(`/squad/${fixture.squadA}`);
        await expect(
            page.getByRole('heading', {name: 'Rcap Squad A'}),
        ).toBeVisible({timeout: 20_000});
        await profileLoaded;
        await expect(page.getByRole('button', {name: /Ton récap/})).toHaveCount(0);

        // Entrée permanente : Profil → Trophées → « Mon récap {année} ».
        await page.goto('/profile');
        await page.getByRole('button', {name: 'Trophées', exact: true}).click();
        const entry = page.getByRole('button', {name: new RegExp(`Mon récap ${year}`)});
        await expect(entry).toBeVisible({timeout: 20_000});
        await entry.click();
        await expect(recapDialog(page)).toBeVisible();
        await expectIntro(page, year);
        await pausePlayback(page);

        const dialog = recapDialog(page);
        await expect(dialog.getByText('Salut RcapAlpha')).toBeVisible();
        await expect(dialog.getByText('11 apéros plus tard…')).toBeVisible();

        // Chiffres clés.
        await advanceTo(page, 'Tes chiffres clés');
        for (const label of ['Apéros', 'Lancés', 'Potes', 'Squads', 'Bars', 'Villes']) {
            await expect(dialog.getByText(label, {exact: true})).toBeVisible();
        }
        await expect(dialog.getByText('11', {exact: true})).toBeVisible();

        // Premier et dernier apéro.
        await advanceTo(page, 'Premier et dernier apéro');
        await expect(dialog.getByText('9 janvier')).toBeVisible();
        await expect(dialog.getByText('31 décembre')).toBeVisible();
        await expect(dialog.getByText('Le Comptoir E2E')).toBeVisible();
        await expect(dialog.getByText('La Cave E2E')).toBeVisible();

        // Meilleurs potes : podium top 3 et comptes partagés.
        await advanceTo(page, 'Tes meilleurs potes');
        await expect(dialog.getByText('Ton trio de choc')).toBeVisible();
        await expect(dialog.getByText('RcapBravo')).toBeVisible();
        await expect(dialog.getByText('RcapCharlie')).toBeVisible();
        await expect(dialog.getByText('RcapDelta')).toBeVisible();
        await expect(dialog.getByText('11 apéros ensemble')).toBeVisible();
        await expect(dialog.getByText('9 apéros ensemble')).toBeVisible();
        await expect(dialog.getByText('6 apéros ensemble')).toBeVisible();

        // Semaine rush : libellé du lundi local et jour de pointe, dérivés de l'API.
        await advanceTo(page, 'Ta semaine rush');
        expect(personal.rush_week, 'semaine rush absente des fixtures').not.toBeNull();
        await expect(
            dialog.getByText(`Semaine du ${formatDateOnly(personal.rush_week!.start_date)}`),
        ).toBeVisible();
        await expect(dialog.getByText('3 apéros cette semaine-là')).toBeVisible();
        expect(personal.peak_day, 'jour de pointe absent des fixtures').not.toBeNull();
        await expect(
            dialog.getByText(
                `Ton jour de pointe : ${formatDateOnlyWithWeekday(personal.peak_day!.date)} (2 apéros).`,
            ),
        ).toBeVisible();

        // QG et Bardex.
        await advanceTo(page, 'Ton QG et ton Bardex');
        await expect(dialog.getByText('Le Comptoir E2E')).toBeVisible();
        await expect(dialog.getByText('6 visites')).toBeVisible();
        await expect(dialog.getByText('2 cartes')).toBeVisible();
        await expect(dialog.getByText('La Cave E2E')).toBeVisible();
        await expect(dialog.getByText('Épique')).toBeVisible();

        // Habitudes : réaction au comptoir (initiateur exclu).
        await advanceTo(page, 'Tes habitudes');
        await expect(dialog.getByText('Le plus rapide au comptoir')).toBeVisible();
        await expect(dialog.getByText('sur 7 appels')).toBeVisible();

        // Série de présence.
        await advanceTo(page, 'Ta série');
        await expect(dialog.getByText('6 apéros', {exact: true})).toBeVisible();
        await expect(dialog.getByText(/d’affilée dans Rcap Squad A/)).toBeVisible();

        // Hibernation (vedette) et non-réponses (secondaire).
        await advanceTo(page, 'Ta grande hibernation');
        await expect(dialog.getByText('88 jours')).toBeVisible();
        await expect(dialog.getByText('Du 2 octobre au 29 décembre')).toBeVisible();
        await expect(dialog.getByText('2 apéros sans réponse de ta part')).toBeVisible();

        // Personnalité : règles pures sur les totaux des fixtures (Le Meneur).
        await advanceTo(page, 'Ta personnalité apéro');
        await expect(dialog.getByText('Le Meneur')).toBeVisible();
        await expect(dialog.getByText('5 lancés')).toBeVisible();

        // Classements de la squad (stories 11 à 14).
        await advanceTo(page, /Joueurs · Rcap Squad A/);
        await expect(dialog.getByText('14 apéros de squad cette année')).toBeVisible();
        await expect(dialog.getByText('565 pts')).toBeVisible();
        await advanceTo(page, /La piscine · Rcap Squad A/);
        await expect(dialog.getByText('2e ex æquo').first()).toBeVisible();
        await expect(dialog.getByText('RcapDelta')).toBeVisible();
        await advanceTo(page, /La boutique · Rcap Squad A/);
        await expect(dialog.getByText('Capsules dépensées, au prix actuel.')).toBeVisible();
        await expect(dialog.getByText('1er ex æquo').first()).toBeVisible();
        await advanceTo(page, /L.hibernation · Rcap Squad A/);

        // Carte finale : Rejouer + Classements avec l'année en query.
        await advanceTo(page, /À l.année prochaine/);
        await expect(dialog.getByText('11 apéros', {exact: true})).toBeVisible();
        await expect(dialog.getByText('Le Meneur')).toBeVisible();
        const rankings = dialog.getByRole('link', {name: 'Classements'});
        await expect(rankings).toHaveAttribute(
            'href',
            `/recap/squad/${fixture.squadA}?year=${year}`,
        );
        await dialog.getByRole('button', {name: 'Rejouer'}).click();
        await expectIntro(page, year);
        await pausePlayback(page);

        // La carte finale mène au récap squad, puis retour au récap perso.
        await advanceTo(page, /À l.année prochaine/);
        await page.getByRole('link', {name: 'Classements'}).click();
        await expect(page).toHaveURL(
            new RegExp(`/recap/squad/${fixture.squadA}\\?year=${year}$`),
        );
        await expect(storyHeading(page)).toHaveText(/Joueurs · Rcap Squad A/);
        await page.getByRole('button', {name: 'Revenir au récap perso'}).click();
        await expect(page).toHaveURL(/\/recap$/);
        await expectIntro(page, year);
    } finally {
        purgeRecapFixture();
    }
});

test('Récap — tap, maintien, swipe bas et clavier', async ({page, request}) => {
    const year = recapYear();
    createRecapFixture(year);
    removePendingReveals();
    try {
        await loginAs(page, request, RECAP_USERS.alpha, RECAP_PASSWORD);
        await page.goto(`/recap/${year}`);
        await expect(recapDialog(page)).toBeVisible();
        await expectIntro(page, year);

        // Tap droite puis gauche.
        await page.getByRole('button', {name: 'Story suivante'}).click();
        await expect(storyHeading(page)).toHaveText('Tes chiffres clés');
        await page.getByRole('button', {name: 'Story précédente'}).click();
        await expectIntro(page, year);

        // Clavier : flèches.
        await page.keyboard.press('ArrowRight');
        await expect(storyHeading(page)).toHaveText('Tes chiffres clés');
        await page.keyboard.press('ArrowLeft');
        await expectIntro(page, year);

        // Maintien plus long qu'une story : lecture figée, aucun tap déclenché.
        const viewport = page.viewportSize();
        expect(viewport, 'viewport mobile attendu').not.toBeNull();
        const x = (viewport?.width ?? 428) * 0.7;
        const y = (viewport?.height ?? 727) * 0.6;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.waitForTimeout(6500);
        await expectIntro(page, year);
        await page.mouse.up();
        await page.waitForTimeout(500);
        // Si le maintien n'avait pas pausé, l'auto-avance aurait déjà changé de story.
        await page.getByRole('button', {name: 'Story suivante'}).click();
        await expect(storyHeading(page)).toHaveText('Tes chiffres clés');

        // Swipe vers le bas : fermeture du récap.
        await page.mouse.move(x, 150);
        await page.mouse.down();
        await page.mouse.move(x, 400, {steps: 12});
        await page.mouse.up();
        await expect(recapDialog(page)).toHaveCount(0);
        await expect(page).toHaveURL(/\/dashboard$/);

        // Échap : fermeture.
        await page.goto(`/recap/${year}`);
        await expect(recapDialog(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(recapDialog(page)).toHaveCount(0);
    } finally {
        purgeRecapFixture();
    }
});

test.describe('Récap — mouvement réduit', () => {
    test('Récap — mouvement réduit : aucune auto-avance, navigation manuelle', async ({page, request}) => {
        const year = recapYear();
        createRecapFixture(year);
        removePendingReveals();
        try {
            await loginAs(page, request, RECAP_USERS.alpha, RECAP_PASSWORD);
            await page.emulateMedia({reducedMotion: 'reduce'});
            // Horloge factice installée AVANT le chargement : les minuteurs du
            // viewer sont réellement pilotés, `runFor` avancerait une
            // auto-avance si elle existait encore.
            await page.clock.install();
            await page.goto(`/recap/${year}`);
            await expect(recapDialog(page)).toBeVisible();
            await expectIntro(page, year);

            const disabled = page.getByRole('button', {name: 'Lecture automatique désactivée'});
            await expect(disabled).toBeVisible();
            await expect(disabled).toBeDisabled();

            // Aucune auto-avance en mouvement réduit (WCAG 2.2.2) : 7 s de
            // minuteurs factices, au-delà de la durée d'une story.
            await page.clock.runFor(7000);
            await expectIntro(page, year);

            // La navigation manuelle reste disponible.
            await page.keyboard.press('ArrowRight');
            await expect(storyHeading(page)).toHaveText('Tes chiffres clés');
        } finally {
            purgeRecapFixture();
        }
    });
});

test('Récap — décembre : icône de squad, année vide et sélecteurs en replace', async ({page, request}) => {
    const year = recapYear();
    const currentYear = parisYear();
    await page.clock.setFixedTime(decemberInstant());
    const fixture = createRecapFixture(year);
    removePendingReveals();
    try {
        await loginAs(page, request, RECAP_USERS.alpha, RECAP_PASSWORD);

        // Entrée principale : icône discrète de la carte de squad en décembre.
        await page.goto(`/squad/${fixture.squadA}`);
        await expect(page.locator('canvas').first()).toBeVisible({timeout: 20_000});
        const icon = page.getByRole('button', {name: `Ton récap ${currentYear}`});
        await expect(icon).toBeVisible({timeout: 20_000});
        await icon.click();
        await expect(page).toHaveURL(/\/recap$/);

        // L'année en cours n'a aucun apéro (fixtures sur N−1) : écran dédié.
        await expect(
            page.getByRole('heading', {name: 'Ton année commence ici'}),
        ).toBeVisible({timeout: 20_000});
        await expect(
            page.getByText('Aucun apéro rejoint cette année. On se retrouve au comptoir ?'),
        ).toBeVisible();

        // Une année disponible ouvre les stories.
        await page.getByRole('button', {name: String(year), exact: true}).click();
        await expect(page).toHaveURL(new RegExp(`/recap/${year}$`));
        await expect(recapDialog(page)).toBeVisible();
        await expectIntro(page, year);
        await pausePlayback(page);

        // Sélecteur d'année : navigation en replace (aucune entrée d'historique).
        if (year - 1 >= 2024) {
            const yearSelect = page.getByRole('combobox', {name: 'Année du récap'});
            await expect(yearSelect).toBeVisible();
            await expect(yearSelect).toHaveValue(String(year));
            const historyBefore = await page.evaluate(() => history.length);
            await yearSelect.selectOption(String(year - 1));
            await expect(page).toHaveURL(new RegExp(`/recap/${year - 1}$`));
            await expect(storyHeading(page)).toHaveText(`Ton année BeerCall ${year - 1}`);
            expect(await page.evaluate(() => history.length)).toBe(historyBefore);
            await page.getByRole('combobox', {name: 'Année du récap'}).selectOption(String(year));
            await expectIntro(page, year);
            await pausePlayback(page);
        }

        // Sélecteur de squad : replace, puis la story suit la squad choisie.
        const squadSelect = page.getByRole('combobox', {name: 'Squad du récap'});
        await expect(squadSelect).toBeVisible();
        const historyBefore = await page.evaluate(() => history.length);
        const squadResponse = page.waitForResponse((response) =>
            response.url().includes(`/api/recap/squads/${fixture.squadB}`),
        );
        await squadSelect.selectOption(String(fixture.squadB));
        await expect(page).toHaveURL(new RegExp(`squad=${fixture.squadB}`));
        await squadResponse;
        expect(await page.evaluate(() => history.length)).toBe(historyBefore);
        await advanceTo(page, /Joueurs · Rcap Squad B/);

        // Squad B : la ligne du lecteur (un seul apéro) est visible avec son
        // état court, la limite « deux dormeurs + lecteur » étant respectée.
        await advanceTo(page, /L.hibernation · Rcap Squad B/);
        await expect(recapDialog(page).getByText('34 jours')).toBeVisible();
        await expect(recapDialog(page).getByText(/RcapAlpha \(toi\)/)).toBeVisible();
        await expect(recapDialog(page).getByText('1 seul apéro')).toBeVisible();

        // Icônes de squad rendues telles quelles : aucune clé brute en texte.
        const dialogText = await recapDialog(page).innerText();
        expect(dialogText).not.toMatch(/\b(beer|pizza|wine)\b/);

        // URLs invalides : normalisation en `replace`, jamais d'écran blanc.
        await page.goto('/recap/abc');
        await expect(page).toHaveURL(/\/recap$/);
        await page.goto('/recap/2023');
        await expect(page).toHaveURL(/\/recap$/);
        await page.goto('/recap/squad/abc');
        await expect(page).toHaveURL(/\/recap$/);
        await page.goto(`/recap/squad/${fixture.squadA}?year=2023`);
        await expect(page).toHaveURL(
            new RegExp(`/recap/squad/${fixture.squadA}$`),
        );
    } finally {
        purgeRecapFixture();
    }
});

test('Récap — accès squad : 404, 1 membre, boutique sans apéro, non-membre', async ({page, request}) => {
    const year = recapYear();
    const fixture = createRecapFixture(year);
    const boutiqueId = createBoutiqueOnlySquad();
    removePendingReveals();
    let outsiderContext: BrowserContext | null = null;
    try {
        await loginAs(page, request, RECAP_USERS.alpha, RECAP_PASSWORD);

        // Squad inconnue : 404 explicite.
        await page.goto(`/recap/squad/999999999?year=${year}`);
        await expect(page.getByRole('heading', {name: 'Classements indisponibles'})).toBeVisible();
        await expect(page.getByText('Squad introuvable.')).toBeVisible();

        // Squad à un membre : pas de classement, invitation à recruter.
        await page.goto(`/recap/squad/${fixture.squadC}?year=${year}`);
        await expect(page.getByRole('heading', {name: 'Invite tes potes'})).toBeVisible();
        await expect(
            page.getByText(/Les classements s’ouvrent dès que la squad compte deux membres/),
        ).toBeVisible();

        // Boutique sans aucun apéro de l'année : seule « La boutique » reste.
        await page.goto(`/recap/squad/${boutiqueId}?year=${year}`);
        await expect(recapDialog(page)).toBeVisible();
        await expect(storyHeading(page)).toHaveText(/La boutique · Rcap Boutique/);
        await expect(page.getByText('Capsules dépensées, au prix actuel.')).toBeVisible();
        await expect(recapDialog(page).getByText('750', {exact: true}).first()).toBeVisible();
        await expect(page.getByText('2 articles')).toBeVisible();
        expect(await recapDialog(page).innerText()).not.toMatch(/\bwine\b/);

        // Non-membre de la squad : 403 explicite dans l'UI.
        const browser = page.context().browser();
        expect(browser, 'navigateur Playwright attendu').not.toBeNull();
        outsiderContext = await browser!.newContext({
            baseURL: new URL(page.url()).origin,
            viewport: {width: 428, height: 727},
            deviceScaleFactor: 1,
            hasTouch: true,
            isMobile: true,
            locale: 'fr-FR',
            timezoneId: 'Europe/Paris',
        });
        const outsiderPage = await outsiderContext.newPage();
        await loginAs(outsiderPage, request, RECAP_USERS.outsider, RECAP_PASSWORD);
        await outsiderPage.goto(`/recap/squad/${fixture.squadA}?year=${year}`);
        await expect(
            outsiderPage.getByRole('heading', {name: 'Classements indisponibles'}),
        ).toBeVisible();
        await expect(outsiderPage.getByText('Tu ne fais pas partie de cette squad.')).toBeVisible();

        // Hors squad : aucune entrée dans Profil. Elle dépend de
        // `stats.aperos_joined` (0 ici), donc l'assertion est réelle ; l'icône
        // de carte, elle, n'existerait que par construction (pas de carte).
        await outsiderPage.goto('/profile');
        await outsiderPage.getByRole('button', {name: 'Trophées', exact: true}).click();
        await expect(
            outsiderPage.getByRole('region', {name: 'Contenu de la section Trophées'}),
        ).toBeVisible({timeout: 20_000});
        await expect(outsiderPage.getByRole('button', {name: /Mon récap/})).toHaveCount(0);
    } finally {
        await outsiderContext?.close();
        purgeRecapFixture();
    }
});

test('Récap — classements différés et Bardex suspendu pendant les stories', async ({page, request}) => {
    const year = recapYear();
    // On garde la révélation Bardex en attente de la fixture : c'est elle que
    // l'hôte doit taire pendant le récap.
    createRecapFixture(year);
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    try {
        await loginAs(page, request, RECAP_USERS.alpha, RECAP_PASSWORD);

        // La requête squad traîne : tant qu'elle est en vol, `squadPending`
        // maintient l'écran « Ton récap arrive… » même une fois le récap perso
        // chargé, puis le viewer s'ouvre.
        await page.route('**/api/recap/squads/**', async (route) => {
            await new Promise((resolve) => setTimeout(resolve, 1200));
            await route.continue();
        });
        const reveals = page.waitForResponse((response) =>
            response.url().includes('/api/bardex/me/pending-reveals'),
        );
        await page.goto(`/recap/${year}`);
        await expect(page.getByRole('heading', {name: 'Ton récap arrive…'})).toBeVisible();
        await expect(storyHeading(page)).toHaveText(`Ton année BeerCall ${year}`, {timeout: 20_000});
        await reveals;

        // L'hôte Bardex est suspendu sous les stories (C2), pas seulement caché.
        await expect(recapDialog(page)).toHaveCount(1);
        await expect(
            page.getByRole('dialog', {name: /Nouveau bar détecté|Carte débloquée/}),
        ).toHaveCount(0);

        // Les classements arrivent après le délai imposé.
        await pausePlayback(page);
        await advanceTo(page, /Joueurs · Rcap Squad A/);
        await advanceTo(page, /À l.année prochaine/);
        await expect(page.getByRole('link', {name: 'Classements'})).toBeVisible();
        // Toujours suspendu après plusieurs secondes de lecture.
        await expect(
            page.getByRole('dialog', {name: /Nouveau bar détecté|Carte débloquée/}),
        ).toHaveCount(0);

        // Hors du récap, la révélation Bardex reprend : l'hôte était suspendu.
        await page.keyboard.press('Escape');
        await expect(
            page.getByRole('dialog', {name: /Nouveau bar détecté|Carte débloquée/}),
        ).toBeVisible({timeout: 20_000});
        expect(pageErrors, `erreurs de page : ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
        purgeRecapFixture();
    }
});

test('Récap — squad sans classement : récap perso seul, sans crash', async ({page, request}) => {
    const year = recapYear();
    createRecapFixture(year);
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    try {
        // RcapSingle n'a pas de squad à deux membres : `activeSquadId` reste
        // null, donc la requête squad est désactivée. C'est exactement le cas
        // qui plantait avant les clés React Query séparées (c03c1a7).
        await loginAs(page, request, RECAP_USERS.single, RECAP_PASSWORD);
        await page.goto(`/recap/${year}`);
        await expect(recapDialog(page)).toBeVisible({timeout: 20_000});
        await expectIntro(page, year);
        await expect(recapDialog(page).getByText('Une année qui commence à peine.')).toBeVisible();
        await pausePlayback(page);

        // On déroule toute la séquence : aucune story de classement de squad.
        const titles: string[] = [];
        for (let step = 0; step < 12; step += 1) {
            const heading = storyHeading(page);
            const text = (await heading.textContent()) ?? '';
            titles.push(text);
            if (/Ta personnalité apéro/.test(text)) {
                await expect(recapDialog(page).getByText('Le Petit Nouveau')).toBeVisible();
            }
            if (/À l.année prochaine/.test(text)) break;
            await page.getByRole('button', {name: 'Story suivante'}).click();
        }
        expect(titles.length, `stories : ${titles.join(' | ')}`).toBeGreaterThan(2);
        expect(titles.join(' | ')).not.toMatch(/Joueurs|La piscine|La boutique|hibernation/);

        // Carte finale : lieu fétiche de type `name` et personnalité primo-arrivant.
        await expect(recapDialog(page).getByText('Ton QG : Solo')).toBeVisible();
        await expect(recapDialog(page).getByText('Le Petit Nouveau')).toBeVisible();
        await expect(page.getByRole('link', {name: 'Classements'})).toHaveCount(0);
        await expect(
            recapDialog(page).getByText('Invite tes potes pour débloquer les classements.'),
        ).toBeVisible();

        expect(pageErrors, `erreurs de page : ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
        purgeRecapFixture();
    }
});

test('Récap — erreurs réseau : Réessayer côté perso puis classements', async ({page, request}) => {
    const year = recapYear();
    createRecapFixture(year);
    removePendingReveals();
    try {
        await loginAs(page, request, RECAP_USERS.alpha, RECAP_PASSWORD);

        // Récap perso : toutes les tentatives échouent tant que `failing` est
        // vrai ; le clic sur Réessayer passe le drapeau à faux, sans compter
        // les tentatives de React Query.
        let failing = true;
        await page.route('**/api/recap/me**', async (route) => {
            if (failing) {
                await route.fulfill({
                    status: 500,
                    contentType: 'application/json',
                    body: JSON.stringify({detail: 'boom'}),
                });
                return;
            }
            await route.continue();
        });
        await page.goto(`/recap/${year}`);
        await expect(
            page.getByRole('heading', {name: 'Impossible de charger ton récap'}),
        ).toBeVisible({timeout: 20_000});
        failing = false;
        await page.getByRole('button', {name: 'Réessayer'}).click();
        await expect(recapDialog(page)).toBeVisible({timeout: 20_000});
        await expectIntro(page, year);
        await page.unroute('**/api/recap/me**');

        // Classements : même drapeau. L'échec ne bloque pas les stories perso ;
        // l'erreur est portée par la carte finale. La latence contrôlée rend
        // l'état de chargement observable et reproduit la course CI (réponse
        // pendant le rendu suivant du clic).
        const RETRY_LATENCY_MS = 700;
        let squadFailing = true;
        await page.route('**/api/recap/squads/**', async (route) => {
            if (squadFailing) {
                await route.fulfill({
                    status: 500,
                    contentType: 'application/json',
                    body: JSON.stringify({detail: 'boom'}),
                });
                return;
            }
            await new Promise((resolve) => setTimeout(resolve, RETRY_LATENCY_MS));
            await route.continue();
        });
        await page.goto(`/recap/${year}`);
        await expect(recapDialog(page)).toBeVisible({timeout: 20_000});
        await expectIntro(page, year);
        await pausePlayback(page);
        await advanceTo(page, /À l.année prochaine/);
        await expect(
            page.getByText(/Les classements de la squad n.ont pas pu être chargés/),
        ).toBeVisible();

        // Reprise : on attend la réponse avant de conclure (en CI, elle arrive
        // après le prochain rendu). Le viewer ne doit ni remonter à l'intro ni
        // perdre sa pause ; la carte finale se met à jour sur place.
        squadFailing = false;
        const squadRetry = page.waitForResponse((response) =>
            response.url().includes('/api/recap/squads/') && response.ok(),
        );
        await page.getByRole('button', {name: 'Réessayer'}).click();
        // Aucun écran plein écran : le viewer reste monté pendant la reprise.
        await expect(
            page.getByRole('heading', {name: 'Ton récap arrive…'}),
        ).toHaveCount(0);
        // La carte finale annonce le rechargement des classements (role=status).
        const loadingStatus = page
            .getByRole('status')
            .filter({hasText: 'Chargement des classements…'});
        await expect(loadingStatus).toBeVisible();
        await squadRetry;
        await expect(loadingStatus).toHaveCount(0);
        await expect(storyHeading(page)).toHaveText(/À l.année prochaine/);
        await expect(page.getByRole('button', {name: 'Reprendre la lecture'})).toBeVisible();
        // Focus rendu au lien utile à la fin du rechargement, dans le dialogue.
        const rankings = page.getByRole('link', {name: 'Classements'});
        await expect(rankings).toBeVisible();
        await expect(rankings).toBeFocused();
    } finally {
        purgeRecapFixture();
    }
});
