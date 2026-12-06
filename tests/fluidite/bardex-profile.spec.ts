/**
 * Bardex — programmation, profil d’autrui et reduced-motion (E3, E5)
 *
 * Parcours E2E réels de la recette (plan-bardex, phase 7). Helpers partagés
 * dans `bardexSupport.ts` ; nettoyage après chaque test.
 */
import {test, expect} from './base';
import {loginAs} from './contextTracker';
import {
    PASSWORD,
    stamp,
    readBar,
    activeBarTotal,
    userId,
    userState,
    aperoState,
    seedEndedVisit,
    seedCapture,
    auth,
    createUser,
    createSquad,
    joinSquad,
    pendingReveals,
    barStats,
    openDashboard,
    waitForFix,
    addToBardex,
    searchCard,
    selectCapturedCard,
    selectLockedCard,
    flipCard,
    openScheduleModal,
    scheduleInBar,
    startScheduled,
    joinActive,
    setCleanupState,
    cleanupAfterTest,
} from './bardexSupport';

test.afterEach(cleanupAfterTest);

test.describe('Bardex — programmation, profil d’autrui et reduced-motion (E3, E5)', () => {
    test('E3 - apéro programmé dans un bar, démarrage/join avec capture et podium restreint', async ({
        page,
        request,
    }) => {
        test.setTimeout(150_000);
        const suffix = stamp();
        const owner = `E2EBx3a${suffix}`;
        const starter = `E2EBx3b${suffix}`;
        const joiner = `E2EBx3c${suffix}`;
        const outsider = `E2EBx3d${suffix}`;
        const squadName = `E2E Bardex E3 ${suffix}`;
        const outsiderSquadName = `E2E Bardex E3o ${suffix}`;
        const aperoName = `E2E Bardex E3 apéro ${suffix}`;
        const outsiderVisit = `E2E Bardex E3 anonyme ${suffix}`;
        setCleanupState({
            usernames: [owner, starter, joiner, outsider],
            squadNames: [squadName, outsiderSquadName],
            aperoNames: [aperoName, outsiderVisit],
        });

        const bar = readBar('cambridge-arms');
        const nearGps = {latitude: bar.latitude + 0.0008, longitude: bar.longitude};

        const ownerTokens = await createUser(request, owner);
        const starterTokens = await createUser(request, starter);
        const joinerTokens = await createUser(request, joiner);
        const outsiderTokens = await createUser(request, outsider);
        const squad = await createSquad(request, ownerTokens, squadName);
        await joinSquad(request, starterTokens, squad.invite_code);
        await joinSquad(request, joinerTokens, squad.invite_code);
        // Le visiteur hors squad a sa propre squad et y a lancé un apéro terminé :
        // état réel possible dans l'app, sans partage de squad avec le lecteur.
        const outsiderSquad = await createSquad(request, outsiderTokens, outsiderSquadName);
        const outsiderId = userId(outsider);

        // Programmation à distance, bar choisi dans la combobox.
        await page.context().setGeolocation({latitude: bar.latitude + 0.02, longitude: bar.longitude});
        await loginAs(page, request, owner, PASSWORD);
        await openDashboard(page, squad.id);
        await waitForFix(page);
        const scheduleDialog = await openScheduleModal(page);
        await scheduleInBar(page, scheduleDialog, bar, aperoName);

        const scheduled = aperoState([aperoName]);
        expect(scheduled).toHaveLength(1);
        expect(scheduled[0]).toMatchObject({status: 'SCHEDULED', bar_id: bar.id});

        // L'ami démarre sur place : capture + trophées.
        await page.context().setGeolocation(nearGps);
        await loginAs(page, request, starter, PASSWORD);
        await openDashboard(page, squad.id);
        await waitForFix(page);
        await startScheduled(page, aperoName);

        // Le 2e ami rejoint sur place : capture + trophées.
        await loginAs(page, request, joiner, PASSWORD);
        await openDashboard(page, squad.id);
        await waitForFix(page);
        await joinActive(page, aperoName);

        // Un visiteur hors squad visite le même bar via son propre apéro terminé.
        seedEndedVisit({
            squadId: outsiderSquad.id,
            creatorId: outsiderId,
            visitorId: outsiderId,
            bar,
            name: outsiderVisit,
        });

        const starterId = userId(starter);
        const joinerId = userId(joiner);
        for (const participantId of [starterId, joinerId]) {
            const captured = userState(participantId).captures;
            expect(captured).toHaveLength(1);
            expect(captured[0].bar_id).toBe(bar.id);
            expect(captured[0].trophies_awarded).toBeGreaterThan(0);
        }

        const stats = await barStats(request, ownerTokens, bar.id);
        expect(stats.total_visitors).toBe(3);
        expect(stats.my_visits).toBe(0);
        expect(stats.my_rank).toBeNull();
        expect(stats.podium).toHaveLength(3);
        const names = stats.podium.map((entry) => entry.username);
        expect(names).toEqual(expect.arrayContaining([starter, joiner]));
        const anonymous = stats.podium.find((entry) => entry.username === 'Anonyme');
        expect(anonymous).toBeDefined();
        expect(anonymous?.user_id).toBeNull();

        // Le propriétaire voit le même podium dans l'inspecteur (carte non capturée).
        await loginAs(page, request, owner, PASSWORD);
        await page.goto('/profile?tab=bardex');
        await expect(page.getByRole('region', {name: 'Mon Bardex'})).toBeVisible({timeout: 20_000});
        await searchCard(page, bar.name);
        const section = await selectLockedCard(page, bar.name, bar.dex_num);
        await flipCard(section);
        await expect(section.getByText(starter, {exact: true})).toBeVisible();
        await expect(section.getByText(joiner, {exact: true})).toBeVisible();
        await expect(section.getByText('Anonyme', {exact: true})).toBeVisible();
    });

    test('E5 - Bardex d’un ami en lecture seule, filtres, avatar, reduced motion et erreurs API', async ({
        page,
        request,
    }) => {
        test.setTimeout(150_000);
        const suffix = stamp();
        const viewer = `E2EBx5v${suffix}`;
        const friendName = `E2EBx5f${suffix}`;
        const squadName = `E2E Bardex E5 ${suffix}`;
        setCleanupState({usernames: [viewer, friendName], squadNames: [squadName], aperoNames: []});

        const capturedBar = readBar('la-solera');
        const maskedBar = readBar('a-cocktail-collective');
        const replayBar = readBar('le-brixton');
        const total = activeBarTotal(capturedBar.city);

        const viewerTokens = await createUser(request, viewer);
        const friendTokens = await createUser(request, friendName);
        // Squad commune : le profil consulté est réellement celui d'un ami.
        const squad = await createSquad(request, viewerTokens, squadName);
        await joinSquad(request, friendTokens, squad.invite_code);
        const viewerId = userId(viewer);
        const friendId = userId(friendName);
        const friendCaptureId = seedCapture({userId: friendId, bar: capturedBar, revealed: true});

        await loginAs(page, request, viewer, PASSWORD);
        await page.goto(`/profile/${friendId}`);
        await expect(page.getByRole('button', {name: 'Trophées', exact: true})).toBeVisible({
            timeout: 20_000,
        });
        await expect(page.getByRole('button', {name: 'Bardex', exact: true})).toBeVisible();
        await expect(page.getByRole('button', {name: 'Vestiaire', exact: true})).toHaveCount(0);
        await page.getByRole('button', {name: 'Bardex', exact: true}).click();
        await expect(page.getByRole('region', {name: 'Son Bardex'})).toBeVisible({timeout: 20_000});
        await expect(page.getByRole('progressbar').first())
            .toHaveAttribute('aria-label', `Cartes capturées : 1 sur ${total}`);
        await expect(page.getByText('Son Bardex', {exact: true}).first()).toBeVisible();
        await expect(page.getByText(`1 / ${total}`, {exact: true}).first()).toBeVisible();

        // Carte capturée : champs dévoilés et « TES VIS. ».
        await searchCard(page, capturedBar.name);
        let section = await selectCapturedCard(page, capturedBar.name);
        await expect(section.getByRole('img', {name: `Illustration de la carte ${capturedBar.name}`}))
            .toBeVisible();
        await expect(section.getByText(/TES VIS\./).first()).toBeVisible();
        await expect(section.getByText(/SOL\./).first()).toBeVisible();
        // Lecture seule et données bien celles de l'ami consulté.
        await expect(page.getByRole('heading', {level: 1, name: friendName})).toBeVisible();
        await expect(page.getByRole('button', {name: 'Se déconnecter'})).toHaveCount(0);

        // Carte non capturée : silhouette et champs masqués.
        await searchCard(page, maskedBar.name);
        section = await selectLockedCard(page, maskedBar.name, maskedBar.dex_num);
        await expect(section.getByText('???', {exact: true}).first()).toBeVisible();
        await expect(section.locator('img[alt^="Illustration de la carte"]')).toHaveCount(0);
        await expect(section.getByText(`Illustration non dévoilée du bar ${maskedBar.name}`, {exact: true}))
            .toHaveCount(1);

        // Filtres : vider la recherche de la carte masquée avant de les ouvrir,
        // sinon la carte légendaire capturée ne donne pas « 1 carte ».
        await searchCard(page, '');
        await page.getByRole('button', {name: /^Filtres/}).click();
        const filters = page.getByRole('region', {name: 'Filtres du Bardex'});
        await expect(filters).toBeVisible();
        await filters.getByRole('button', {name: /^Légendaire \d+$/}).click();
        await filters.getByRole('button', {name: /^Capturées \d+$/}).click();
        await expect(filters.getByText(/^1 carte$/)).toBeVisible();
        await filters.getByRole('button', {name: 'Réinitialiser'}).click();

        // Quartier : un vrai quartier du catalogue, résultat compté depuis l'option.
        const districtSelect = filters.locator('label').filter({hasText: /^Quartier/}).locator('select');
        const districtOption = districtSelect.locator('option[value="Saint-Pierre"]');
        await expect(districtOption).toHaveCount(1);
        const districtCount = Number(
            /\((\d+)\)/.exec((await districtOption.textContent()) ?? '')?.[1] ?? 0,
        );
        expect(districtCount).toBeGreaterThan(0);
        await districtSelect.selectOption('Saint-Pierre');
        await expect(filters.getByText(new RegExp(`^${districtCount} cartes?$`))).toBeVisible();
        await filters.getByRole('button', {name: 'Réinitialiser'}).click();

        // Type : valeur réelle du catalogue, résultat vérifié puis réinitialisé.
        const typeSelect = filters.locator('label').filter({hasText: /^Type de bar/}).locator('select');
        const typeOption = typeSelect.locator('option[value="Pub"]');
        await expect(typeOption).toHaveCount(1);
        const typeCount = Number(
            /\((\d+)\)/.exec((await typeOption.textContent()) ?? '')?.[1] ?? 0,
        );
        expect(typeCount).toBeGreaterThan(0);
        await typeSelect.selectOption('Pub');
        await expect(filters.getByText(new RegExp(`^${typeCount} cartes?$`))).toBeVisible();
        await filters.getByRole('button', {name: 'Réinitialiser'}).click();

        // État vide : recherche sans résultat puis réinitialisation.
        await searchCard(page, 'zzzz-introuvable');
        await expect(page.getByText('Aucune carte', {exact: true}).first()).toBeVisible();
        await page.getByRole('button', {name: 'Réinitialiser les filtres'}).click();
        await expect(page.getByRole('button', {name: /Sélectionner la carte non capturée/}).first())
            .toBeVisible();

        // Avatar de l'ami : rotation au glissé, sans quitter son profil.
        await page.getByRole('button', {name: 'Trophées', exact: true}).click();
        const canvas = page.locator('canvas').first();
        await expect(canvas).toBeVisible({timeout: 20_000});
        const canvasBox = await canvas.boundingBox();
        expect(canvasBox, 'canvas avatar sans boîte').not.toBeNull();
        if (!canvasBox) throw new Error('Canvas avatar sans boîte');
        const beforeRotation = await canvas.screenshot();
        await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(
            canvasBox.x + canvasBox.width / 2 + 80,
            canvasBox.y + canvasBox.height / 2,
            {steps: 6},
        );
        await page.mouse.up();
        await page.evaluate(() => new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }));
        const afterRotation = await canvas.screenshot();
        expect(afterRotation.equals(beforeRotation), 'avatar inchangé après le glissé').toBe(false);
        await expect(canvas).toBeVisible();
        expect(new URL(page.url()).pathname).toBe(`/profile/${friendId}`);

        // API : catalogue, stats, collection et révélation étrangère.
        const cities = await request.get('/api/bardex/cities', {headers: auth(viewerTokens)});
        expect(cities.ok()).toBeTruthy();
        expect((await cities.json() as unknown[]).length).toBeGreaterThan(0);

        const bars = await request.get('/api/bardex/bars', {
            headers: auth(viewerTokens),
            params: {city: capturedBar.city},
        });
        expect(bars.ok()).toBeTruthy();
        const catalog = await bars.json() as Array<{
            id: string;
            captured: boolean;
            artwork_url: string | null;
            concept_title: string | null;
        }>;
        const maskedCatalog = catalog.find((bar) => bar.id === maskedBar.id);
        expect(maskedCatalog).toMatchObject({captured: false, artwork_url: null, concept_title: null});
        const emptyCity = await request.get('/api/bardex/bars', {
            headers: auth(viewerTokens),
            params: {city: 'Ville Inexistante'},
        });
        expect(await emptyCity.json() as unknown[]).toEqual([]);

        expect((await request.get('/api/bardex/users/999999/collection', {
            headers: auth(viewerTokens),
        })).status()).toBe(404);
        expect((await request.get('/api/bardex/users/abc/collection', {
            headers: auth(viewerTokens),
        })).status()).toBe(422);
        expect((await request.get('/api/bardex/users/u_abc/collection', {
            headers: auth(viewerTokens),
        })).status()).toBe(422);
        const friendCollection = await request.get(
            `/api/bardex/users/${friendId}/collection`,
            {headers: auth(viewerTokens), params: {city: capturedBar.city}},
        );
        expect(friendCollection.ok()).toBeTruthy();
        expect((await request.get('/api/bardex/bars/bar-inexistant/stats', {
            headers: auth(viewerTokens),
        })).status()).toBe(404);
        expect((await request.post(`/api/bardex/captures/${friendCaptureId}/revealed`, {
            headers: auth(viewerTokens),
        })).status()).toBe(404);
        expect((await request.post('/api/bardex/captures/999999/revealed', {
            headers: auth(viewerTokens),
        })).status()).toBe(404);

        // Rejeu court en `prefers-reduced-motion` : fondu, pas de vol ni de particules.
        seedCapture({userId: viewerId, bar: replayBar, revealed: false});
        await page.emulateMedia({reducedMotion: 'reduce'});
        await page.goto('/profile?tab=bardex');
        const overlay = page.getByRole('dialog', {name: /Nouveau bar détecté|Carte débloquée/});
        await expect(overlay).toBeVisible({timeout: 30_000});
        await expect(overlay.locator('canvas')).toHaveCount(0);
        await page.getByRole('button', {name: `Ouvrir la carte scellée du bar ${replayBar.name}`})
            .click();
        await expect(page.getByRole('heading', {name: 'Carte débloquée !'})).toBeVisible({
            timeout: 10_000,
        });
        await expect(overlay.getByText('BAR-DEX BORDEAUX', {exact: true})).toBeVisible();
        await addToBardex(page, replayBar, true);
        await expect.poll(async () => (await pendingReveals(request, viewerTokens)).length, {
            timeout: 10_000,
        }).toBe(0);

        const viewerCollection = await request.get('/api/bardex/bars', {
            headers: auth(viewerTokens),
            params: {city: capturedBar.city},
        });
        const viewerCatalog = await viewerCollection.json() as Array<{
            id: string;
            captured: boolean;
            artwork_url: string | null;
            concept_title: string | null;
        }>;
        const ownCaptured = viewerCatalog.find((bar) => bar.id === replayBar.id);
        expect(ownCaptured?.captured).toBe(true);
        expect(ownCaptured?.artwork_url).not.toBeNull();
        expect(ownCaptured?.concept_title).not.toBeNull();
    });
});
