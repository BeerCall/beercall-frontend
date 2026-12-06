/**
 * Bardex — capture immédiate, refus et marathon (E1, E2, E4)
 *
 * Parcours E2E réels de la recette (plan-bardex, phase 7). Helpers partagés
 * dans `bardexSupport.ts` ; nettoyage après chaque test.
 */
import {randomUUID} from 'node:crypto';
import {test, expect} from './base';
import {loginAs} from './contextTracker';
import {
    PASSWORD,
    PNG,
    APERO_PLACEHOLDER,
    stamp,
    readBar,
    activeBarTotal,
    userId,
    userState,
    aperoState,
    shiftActiveLaunches,
    seedActiveApero,
    resetJoinStreak,
    auth,
    createUser,
    createSquad,
    joinSquad,
    pendingReveals,
    waitForJobTerminal,
    openDashboard,
    waitForFix,
    openCreateModal,
    chooseBar,
    submitCreateModal,
    expectNoRevealOverlay,
    breakSeal,
    addToBardex,
    flipCard,
    joinActive,
    setCleanupState,
    cleanupAfterTest,
} from './bardexSupport';

test.afterEach(cleanupAfterTest);

test.describe('Bardex — capture immédiate, refus et marathon (E1, E2, E4)', () => {
    test('E1 - apéro immédiat au bar : combobox, sceau, tuiles, vol, inspecteur, tilt et verso', async ({
        page,
        request,
    }) => {
        test.setTimeout(120_000);
        const suffix = stamp();
        const username = `E2EBx1${suffix}`;
        const squadName = `E2E Bardex E1 ${suffix}`;
        const aperoName = `E2E Bardex E1 apéro ${suffix}`;
        setCleanupState({usernames: [username], squadNames: [squadName], aperoNames: [aperoName]});

        const bar = readBar('le-reservoir');
        const total = activeBarTotal(bar.city);
        const gps = {latitude: bar.latitude + 0.0008, longitude: bar.longitude};

        const tokens = await createUser(request, username);
        const squad = await createSquad(request, tokens, squadName);
        const id = userId(username);
        const initial = userState(id);

        await page.context().setGeolocation(gps);
        await loginAs(page, request, username, PASSWORD);
        await openDashboard(page, squad.id);
        await waitForFix(page);

        const dialog = await openCreateModal(page);
        await chooseBar(dialog, bar.name);
        await dialog.getByPlaceholder(APERO_PLACEHOLDER).fill(aperoName);
        await submitCreateModal(dialog);

        // La révélation en attente est exposée par l'API avant même le sceau.
        await expect.poll(async () => (await pendingReveals(request, tokens)).length, {
            timeout: 20_000,
        }).toBe(1);

        const overlay = await breakSeal(page, bar);
        // Une carte est vue dès le sceau brisé : plus de révélation en attente.
        await expect.poll(async () => (await pendingReveals(request, tokens)).length, {
            timeout: 10_000,
        }).toBe(0);

        await expect(overlay.getByText(`+${bar.reward_pills} 💊`, {exact: false}).first()).toBeVisible();
        await expect(overlay.getByText('Capsules').first()).toBeVisible();
        await expect(overlay.getByText('+80 🏆').first()).toBeVisible();
        await expect(overlay.getByText('Trophées').first()).toBeVisible();
        await expect(overlay.getByText('👑 MAIRE').first()).toBeVisible();
        await expect(overlay.getByText('BAR-DEX BORDEAUX', {exact: true})).toBeVisible();
        await expect(overlay.getByText(new RegExp(`^1 / ${total}$`)).first()).toBeVisible();

        const state = userState(id);
        expect(state.captures).toHaveLength(1);
        const capture = state.captures[0];
        expect(capture.bar_id).toBe(bar.id);
        expect(capture.reward_pills_awarded).toBe(bar.reward_pills);
        expect(capture.trophies_awarded).toBe(80);
        expect(capture.revealed_at).not.toBeNull();
        // Création : 50 capsules (le bonus « premier lieu » de +20 n'est jamais
        // accordé : l'apéro est flushé avant apply_beer_call_creation_rewards,
        // qui se retrouve donc lui-même comme previous_apero — anomalie
        // préexistante hors Bardex, documentée dans le rapport CI), + reward du bar.
        expect(state.capsules - initial.capsules).toBe(50 + bar.reward_pills);
        expect(state.jobs).toHaveLength(1);
        expect(state.jobs[0]).toMatchObject({status: 'SUCCEEDED', bar_id: bar.id});

        // Rappel idempotent de la révélation déjà posée par l'UI.
        const repeated = await request.post(`/api/bardex/captures/${capture.id}/revealed`, {
            headers: auth(tokens),
        });
        expect(repeated.status()).toBe(204);

        await addToBardex(page, bar);
        await expect(page.getByRole('region', {name: `Carte ${bar.name}`})).toBeVisible();
        await expect(page.getByRole('progressbar').first()).toHaveAttribute('aria-valuenow', '1');

        // Glissé souris : inclinaison réelle de la scène, sans retournement.
        const section = page.getByRole('region', {name: `Carte ${bar.name}`});
        const flip = section.getByRole('button', {name: `Afficher le verso de la carte ${bar.name}`});
        const box = await flip.boundingBox();
        expect(box, 'carte de l’inspecteur sans boîte').not.toBeNull();
        if (!box) throw new Error('Carte de l’inspecteur sans boîte');
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        // La carte est réduite par `scale` (≈93×132 px en CI) : glissé borné à
        // la boîte réelle ; |rotateY| > 10° exige au moins ~19 px (rotateY = dx * 0.55).
        const dragX = Math.max(19, Math.min(24, box.width * 0.25));
        const dragY = Math.max(6, Math.min(12, box.height * 0.1));
        await page.mouse.move(
            box.x + box.width / 2 + dragX,
            box.y + box.height / 2 - dragY,
            {steps: 6},
        );
        // Conteneur d'inclinaison = parent direct du bouton de la carte (la roue
        // des squads du tableau de bord, restée montée, porte aussi `cursor-grab`).
        const tilt = flip.locator('xpath=..');
        const rotateYDegrees = () => tilt.evaluate((element) => {
            const match = /rotateY\((-?[\d.]+)deg\)/.exec(element.style.transform);
            return match ? Math.abs(Number(match[1])) : 0;
        });
        await expect.poll(rotateYDegrees).toBeGreaterThan(10);
        await page.mouse.up();
        await expect(flip).toHaveAttribute('aria-pressed', 'false');

        await flipCard(section);
        await expect(section.getByRole('button', {name: `Afficher le recto de la carte ${bar.name}`}))
            .toHaveAttribute('aria-pressed', 'true');
        await expect(section.getByText('PODIUM PILIERS').first()).toBeVisible();
        await expect(section.getByText('👑 MAIRE').first()).toBeVisible();
    });

    test('E2 - bar trop loin refusé, lieu retiré sans animation, 422/404 et clé d’idempotence', async ({
        page,
        request,
    }) => {
        test.setTimeout(120_000);
        const suffix = stamp();
        const username = `E2EBx2${suffix}`;
        const idemUser = `E2EBx2i${suffix}`;
        const squadName = `E2E Bardex E2 ${suffix}`;
        const idemSquadName = `E2E Bardex E2i ${suffix}`;
        const aperoName = `E2E Bardex E2 apéro ${suffix}`;
        const idemName = `E2E Bardex E2 idem ${suffix}`;
        setCleanupState({
            usernames: [username, idemUser],
            squadNames: [squadName, idemSquadName],
            aperoNames: [aperoName, idemName],
        });

        const farBar = readBar('punta-cana');
        const idemBar = readBar('absolem');
        // ~2,2 km au sud du bar : hors de la zone de capture.
        const gps = {latitude: farBar.latitude - 0.02, longitude: farBar.longitude};

        const tokens = await createUser(request, username);
        const squad = await createSquad(request, tokens, squadName);
        const id = userId(username);
        const initial = userState(id);

        await page.context().setGeolocation(gps);
        await loginAs(page, request, username, PASSWORD);
        await openDashboard(page, squad.id);
        await waitForFix(page);

        const dialog = await openCreateModal(page);
        await chooseBar(dialog, farBar.name);
        await dialog.getByPlaceholder(APERO_PLACEHOLDER).fill(aperoName);
        await dialog.getByRole('button', {name: /LANCER L'APPEL/}).click();
        await expect(page.getByText(/ou retire le lieu/i).first()).toBeVisible({timeout: 20_000});
        await expect(dialog).toBeVisible();

        // Retirer le lieu : l'apéro part sans bar, donc sans capture ni animation.
        await dialog.getByRole('button', {name: 'Effacer le lieu'}).click();
        await expect(dialog.getByText(farBar.name, {exact: true})).toHaveCount(0);
        await submitCreateModal(dialog);
        // Recharger prouve qu'aucune révélation n'apparaît après un vrai
        // rafraîchissement de `pending-reveals`, sans course avec la fermeture.
        await page.reload();
        await expect(page.locator('[data-bottom-nav]')).toBeVisible({timeout: 30_000});
        await waitForFix(page);
        await expectNoRevealOverlay(page);
        await expect.poll(async () => (await pendingReveals(request, tokens)).length, {
            timeout: 10_000,
        }).toBe(0);

        const after = userState(id);
        expect(after.captures).toHaveLength(0);
        // Création sans lieu : 50 capsules (bonus +20 jamais accordé, cf. E1).
        expect(after.capsules - initial.capsules).toBe(50);
        expect(after.jobs).toHaveLength(1);
        expect(after.jobs[0].status).toBe('SUCCEEDED');
        expect(after.jobs[0].bar_id).toBeNull();
        const aperos = aperoState([aperoName]);
        expect(aperos).toHaveLength(1);
        expect(aperos[0]).toMatchObject({status: 'ACTIVE', bar_id: null});

        // Compléments API : nom blanc, programmé sans lieu, bar inconnu.
        const idemTokens = await createUser(request, idemUser);
        const idemSquad = await createSquad(request, idemTokens, idemSquadName);
        const blankName = await request.post(`/api/squads/${idemSquad.id}/beer-calls/`, {
            headers: {...auth(idemTokens), 'Idempotency-Key': randomUUID()},
            multipart: {
                file: {name: 'e2e.png', mimeType: 'image/png', buffer: PNG},
                latitude: String(idemBar.latitude),
                longitude: String(idemBar.longitude),
                location_name: '   ',
            },
        });
        expect(blankName.status()).toBe(422);

        const scheduled = new Date(Date.now() + 3_600_000).toISOString();
        const noPlace = await request.post(`/api/squads/${idemSquad.id}/scheduled-beer-calls/`, {
            headers: auth(idemTokens),
            data: {location_name: `E2E Bardex sans lieu ${suffix}`, scheduled_for: scheduled},
        });
        expect(noPlace.status()).toBe(422);

        const unknownImmediate = await request.post(`/api/squads/${idemSquad.id}/beer-calls/`, {
            headers: {...auth(idemTokens), 'Idempotency-Key': randomUUID()},
            multipart: {
                file: {name: 'e2e.png', mimeType: 'image/png', buffer: PNG},
                latitude: String(idemBar.latitude),
                longitude: String(idemBar.longitude),
                location_name: idemName,
                bar_id: 'bar-inexistant',
            },
        });
        expect(unknownImmediate.status()).toBe(404);

        const unknownScheduled = await request.post(
            `/api/squads/${idemSquad.id}/scheduled-beer-calls/`,
            {
                headers: auth(idemTokens),
                data: {location_name: idemName, bar_id: 'bar-inexistant', scheduled_for: scheduled},
            },
        );
        expect(unknownScheduled.status()).toBe(404);
        expect((await request.get('/api/bardex/bars/bar-inexistant/stats', {
            headers: auth(idemTokens),
        })).status()).toBe(404);

        // Rejeu de la même clé : le job existant est renvoyé tel quel.
        const idemGps = {latitude: idemBar.latitude + 0.0008, longitude: idemBar.longitude};
        const key = randomUUID();
        const enqueue = () => request.post(`/api/squads/${idemSquad.id}/beer-calls/`, {
            headers: {...auth(idemTokens), 'Idempotency-Key': key},
            multipart: {
                file: {name: 'e2e.png', mimeType: 'image/png', buffer: PNG},
                latitude: String(idemGps.latitude),
                longitude: String(idemGps.longitude),
                location_name: idemName,
                bar_id: idemBar.id,
            },
        });
        const first = await enqueue();
        expect(first.status()).toBe(202);
        const firstJob = await first.json() as {job_id: string};
        const second = await enqueue();
        expect(second.status()).toBe(202);
        expect((await second.json() as {job_id: string}).job_id).toBe(firstJob.job_id);
        await waitForJobTerminal(request, idemTokens, idemSquad.id, firstJob.job_id);

        const idemId = userId(idemUser);
        const idemState = userState(idemId);
        expect(idemState.jobs).toHaveLength(1);
        expect(idemState.captures).toHaveLength(1);
        expect(idemState.captures[0].bar_id).toBe(idemBar.id);
    });

    test('E4 - marathon : deux bars actifs, délai d’une heure, même bar refusé et capture unique', async ({
        page,
        request,
    }) => {
        test.setTimeout(180_000);
        const suffix = stamp();
        const owner = `E2EBx4a${suffix}`;
        const friend = `E2EBx4f${suffix}`;
        const witness = `E2EBx4w${suffix}`;
        const squadName = `E2E Bardex E4 ${suffix}`;
        const secondSquadName = `E2E Bardex E4b ${suffix}`;
        const nameA = `E2E Bardex E4 A ${suffix}`;
        const nameB = `E2E Bardex E4 B ${suffix}`;
        const nameJoinB = `E2E Bardex E4 join B ${suffix}`;
        const nameReloadA = `E2E Bardex E4 relance A ${suffix}`;
        const nameCooldownC = `E2E Bardex E4 délai ${suffix}`;
        setCleanupState({
            usernames: [owner, friend, witness],
            squadNames: [squadName, secondSquadName],
            aperoNames: [nameA, nameB, nameJoinB, nameReloadA, nameCooldownC],
        });

        const barA = readBar('a-cocktail-collective');
        const barB = readBar('archie');
        const barC = readBar('la-cueva');
        // A et B sont à ~210 m : sans R8, le 2e lancement serait refusé.
        const between = {
            latitude: (barA.latitude + barB.latitude) / 2,
            longitude: (barA.longitude + barB.longitude) / 2,
        };

        const ownerTokens = await createUser(request, owner);
        const friendTokens = await createUser(request, friend);
        const witnessTokens = await createUser(request, witness);
        const squad = await createSquad(request, ownerTokens, squadName);
        const secondSquad = await createSquad(request, ownerTokens, secondSquadName);
        await joinSquad(request, friendTokens, squad.invite_code);
        await joinSquad(request, witnessTokens, secondSquad.invite_code);
        const ownerId = userId(owner);
        const witnessId = userId(witness);

        // 1) Apéro actif au bar A.
        await page.context().setGeolocation(between);
        await loginAs(page, request, owner, PASSWORD);
        await openDashboard(page, squad.id);
        await waitForFix(page);
        let dialog = await openCreateModal(page);
        await chooseBar(dialog, barA.name);
        await dialog.getByPlaceholder(APERO_PLACEHOLDER).fill(nameA);
        await submitCreateModal(dialog);
        await breakSeal(page, barA);
        await addToBardex(page, barA);

        const captureA = userState(ownerId).captures;
        expect(captureA).toHaveLength(1);

        // Délai anti-farming décalé d'une heure trente par les helpers DB.
        shiftActiveLaunches(ownerId, 90);

        // 2) Un bar voisin différent est accepté, A reste actif.
        await openDashboard(page, squad.id);
        await waitForFix(page);
        dialog = await openCreateModal(page);
        await chooseBar(dialog, barB.name);
        await dialog.getByPlaceholder(APERO_PLACEHOLDER).fill(nameB);
        await submitCreateModal(dialog);
        await breakSeal(page, barB);
        await addToBardex(page, barB);

        await expect.poll(() => {
            const rows = aperoState([nameA, nameB]);
            return rows.filter((row) => row.status === 'ACTIVE').length;
        }, {timeout: 10_000}).toBe(2);

        const captureB = userState(ownerId).captures;
        expect(captureB).toHaveLength(2);
        const captureBId = captureB.find((row) => row.bar_id === barB.id)?.id;
        expect(captureBId).toBeDefined();

        // Un ami rejoint encore A : il reste actif après le passage au bar B.
        await page.context().setGeolocation({
            latitude: barA.latitude + 0.0008,
            longitude: barA.longitude,
        });
        await loginAs(page, request, friend, PASSWORD);
        await openDashboard(page, squad.id);
        await waitForFix(page);
        await joinActive(page, nameA);
        expect(aperoState([nameA])[0].status).toBe('ACTIVE');

        // 3) 2e passage au bar B dans une autre squad : aucun nouveau crédit.
        const capsulesBeforeSecondVisit = userState(ownerId).capsules;
        resetJoinStreak(ownerId);
        seedActiveApero({
            squadId: secondSquad.id,
            creatorId: witnessId,
            bar: barB,
            name: nameJoinB,
            startedSecondsAgo: 200,
        });
        await page.context().setGeolocation({
            latitude: barB.latitude + 0.0008,
            longitude: barB.longitude,
        });
        await loginAs(page, request, owner, PASSWORD);
        await openDashboard(page, secondSquad.id);
        await waitForFix(page);
        await joinActive(page, nameJoinB);

        const afterJoinB = userState(ownerId).captures;
        expect(afterJoinB).toHaveLength(2);
        expect(afterJoinB.find((row) => row.bar_id === barB.id)?.id).toBe(captureBId);
        // Seul le bonus de base du join est crédité (30) : le reward du bar
        // (50) ne l'est jamais une seconde fois pour une capture existante.
        expect(userState(ownerId).capsules - capsulesBeforeSecondVisit).toBe(30);

        // 4) Relance au même bar A : refus « déjà un apéro en cours dans ce bar ».
        await page.context().setGeolocation(between);
        await openDashboard(page, squad.id);
        await waitForFix(page);
        dialog = await openCreateModal(page);
        await chooseBar(dialog, barA.name);
        await dialog.getByPlaceholder(APERO_PLACEHOLDER).fill(nameReloadA);
        await dialog.getByRole('button', {name: /LANCER L'APPEL/}).click();
        await expect(page.getByText(/déjà un apéro en cours dans ce bar/i).first()).toBeVisible({
            timeout: 20_000,
        });
        await dialog.getByRole('button', {name: 'Fermer'}).click();
        await expect(dialog).toHaveCount(0);

        // 5) Nouveau bar < 1 h : refus du délai anti-farming.
        dialog = await openCreateModal(page);
        await chooseBar(dialog, barC.name);
        await dialog.getByPlaceholder(APERO_PLACEHOLDER).fill(nameCooldownC);
        await dialog.getByRole('button', {name: /LANCER L'APPEL/}).click();
        await expect(page.getByText(/moins d'une heure/i).first()).toBeVisible({timeout: 20_000});
        await expect(dialog).toBeVisible();
        await dialog.getByRole('button', {name: 'Fermer'}).click();

        const finalRows = aperoState([nameA, nameB, nameReloadA, nameCooldownC]);
        expect(finalRows.filter((row) => row.status === 'ACTIVE')).toHaveLength(2);
        expect(finalRows.some((row) => row.name === nameReloadA)).toBe(false);
        expect(finalRows.some((row) => row.name === nameCooldownC)).toBe(false);
    });
});
