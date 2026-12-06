/**
 * Bardex — parcours E2E de la recette validée (plan-bardex, phase 7).
 *
 * Support commun aux specs `bardex-capture` et `bardex-profile` : constantes,
 * helpers DB/API/UI et cycle de nettoyage. Aucun test n'est déclaré ici.
 *
 * Données : bars réels de Bordeaux synchronisés au lifespan (coordonnées lues en
 * base, jamais codées en dur), utilisateurs/squads dédiés par story, nettoyage
 * complet en fin de test. Aucun test unitaire, aucun mock de service.
 */
import {expect, type Page} from './base';
import {lastJsonLine, runPython} from './backendState';
import type {APIRequestContext, Locator} from '@playwright/test';

export type Api = APIRequestContext;

export const PASSWORD = 'E2eBardex2026!';
export const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
    'base64',
);
/** Placeholder commun aux deux modales (R7) : les anciens « Ex: Bar Le Central… » n'existent plus. */
export const APERO_PLACEHOLDER = 'Ex : Afterwork du vendredi';
let stampSequence = 0;
export const stamp = () => `${Date.now().toString(36)}${(stampSequence++).toString(36)}`;

export interface BarInfo {
    id: string;
    name: string;
    dex_num: string;
    city: string;
    district: string | null;
    rarity: string;
    reward_pills: number;
    latitude: number;
    longitude: number;
}

export interface Tokens {
    accessToken: string;
    refreshToken: string;
}

export interface SquadInfo {
    id: number;
    invite_code: string;
}

export interface CaptureRow {
    id: number;
    bar_id: string;
    reward_pills_awarded: number;
    trophies_awarded: number;
    revealed_at: string | null;
    captured_at: string;
}

export interface JobRow {
    id: string;
    status: string;
    bar_id: string | null;
    location_name: string;
}

export interface UserState {
    id: number;
    capsules: number;
    captures: CaptureRow[];
    jobs: JobRow[];
}

export interface CleanupState {
    usernames: string[];
    squadNames: string[];
    aperoNames: string[];
}

/** Enregistré par chaque story ; nettoyé après le test, même en cas d'échec. */
let cleanupState: CleanupState | null = null;

export function setCleanupState(state: CleanupState): void {
    cleanupState = state;
}

/** À appeler depuis `test.afterEach` de chaque spec. */
export function cleanupAfterTest(): void {
    if (!cleanupState) return;
    try {
        cleanupData(cleanupState);
    } finally {
        cleanupState = null;
    }
}

/* ------------------------------------------------------------------ */
/* Base de données (conteneur backend)                                 */
/* ------------------------------------------------------------------ */

export function readBar(barId: string): BarInfo {
    const output = runPython(`
import json
from db.database import SessionLocal
from models.bardex import Bar
db = SessionLocal()
try:
    bar = db.get(Bar, ${JSON.stringify(barId)})
    if bar is None:
        print('null')
    else:
        print(json.dumps({
            'id': bar.id,
            'name': bar.name,
            'dex_num': bar.dex_num,
            'city': bar.city,
            'district': bar.district,
            'rarity': bar.rarity,
            'reward_pills': bar.reward_pills,
            'latitude': bar.latitude,
            'longitude': bar.longitude,
            'active': bar.active,
        }))
finally:
    db.close()
`);
    const parsed = JSON.parse(lastJsonLine(output)) as (BarInfo & {active: boolean}) | null;
    if (!parsed || !parsed.active) {
        throw new Error(`Bar Bardex absent ou inactif en base : ${barId}`);
    }
    return parsed;
}

export function activeBarTotal(city: string): number {
    const output = runPython(`
import json
from db.database import SessionLocal
from models.bardex import Bar
db = SessionLocal()
try:
    total = db.query(Bar).filter(Bar.city == ${JSON.stringify(city)}, Bar.active.is_(True)).count()
    print(json.dumps({'total': total}))
finally:
    db.close()
`);
    return (JSON.parse(lastJsonLine(output)) as {total: number}).total;
}

export function userId(username: string): number {
    const output = runPython(`
import json
from db.database import SessionLocal
from models.user import User
db = SessionLocal()
try:
    user = db.query(User).filter(User.username == ${JSON.stringify(username)}).one()
    print(json.dumps({'id': user.id}))
finally:
    db.close()
`);
    return (JSON.parse(lastJsonLine(output)) as {id: number}).id;
}

export function userState(userIdValue: number): UserState {
    const output = runPython(`
import json
from db.database import SessionLocal
from models.user import User
from models.bardex import UserBarCapture
from models.beer_call_job import BeerCallJob
db = SessionLocal()
try:
    user = db.get(User, ${userIdValue})
    captures = db.query(UserBarCapture).filter(
        UserBarCapture.user_id == ${userIdValue}
    ).order_by(UserBarCapture.id).all()
    jobs = db.query(BeerCallJob).filter(
        BeerCallJob.creator_id == ${userIdValue}
    ).order_by(BeerCallJob.created_at).all()
    print(json.dumps({
        'id': user.id,
        'capsules': user.capsules,
        'captures': [
            {
                'id': item.id,
                'bar_id': item.bar_id,
                'reward_pills_awarded': item.reward_pills_awarded,
                'trophies_awarded': item.trophies_awarded,
                'revealed_at': item.revealed_at.isoformat() if item.revealed_at else None,
                'captured_at': item.captured_at.isoformat(),
            }
            for item in captures
        ],
        'jobs': [
            {
                'id': str(job.id),
                'status': job.status.name,
                'bar_id': job.bar_id,
                'location_name': job.location_name,
            }
            for job in jobs
        ],
    }))
finally:
    db.close()
`);
    return JSON.parse(lastJsonLine(output)) as UserState;
}

export function aperoState(names: string[]): Array<{
    id: number;
    name: string;
    status: string;
    bar_id: string | null;
    creator_id: number;
    started_at: string | null;
    ended_at: string | null;
}> {
    const output = runPython(`
import json
from db.database import SessionLocal
from models.apero import Apero
names = json.loads(${JSON.stringify(JSON.stringify(names))})
db = SessionLocal()
try:
    rows = db.query(Apero).filter(Apero.location_name.in_(names)).order_by(Apero.id).all()
    print(json.dumps([
        {
            'id': row.id,
            'name': row.location_name,
            'status': row.status.name,
            'bar_id': row.bar_id,
            'creator_id': row.creator_id,
            'started_at': row.started_at.isoformat() if row.started_at else None,
            'ended_at': row.ended_at.isoformat() if row.ended_at else None,
        }
        for row in rows
    ]))
finally:
    db.close()
`);
    return JSON.parse(lastJsonLine(output)) as Array<{
        id: number;
        name: string;
        status: string;
        bar_id: string | null;
        creator_id: number;
        started_at: string | null;
        ended_at: string | null;
    }>;
}

/** Repousse les lancements actifs du créateur : prouve le délai R8 sans attendre 1 h. */
export function shiftActiveLaunches(userIdValue: number, minutes: number): void {
    runPython(`
from datetime import timedelta
from db.database import SessionLocal
from models.apero import Apero, AperoStatus
db = SessionLocal()
try:
    rows = db.query(Apero).filter(
        Apero.creator_id == ${userIdValue},
        Apero.status == AperoStatus.ACTIVE,
    ).all()
    for row in rows:
        if row.started_at is not None:
            row.started_at = row.started_at - timedelta(minutes=${minutes})
        if row.ended_at is not None:
            row.ended_at = row.ended_at - timedelta(minutes=${minutes})
    db.commit()
    print('SHIFTED=' + str(len(rows)))
finally:
    db.close()
`);
}

export function seedActiveApero(options: {
    squadId: number;
    creatorId: number;
    bar: BarInfo;
    name: string;
    /** Âge du démarrage : > 120 s pour neutraliser le bonus flash du join. */
    startedSecondsAgo?: number;
}): number {
    const startedSecondsAgo = options.startedSecondsAgo ?? 0;
    const output = runPython(`
from datetime import datetime, timezone, timedelta
from db.database import SessionLocal
from models.apero import Apero, AperoStatus
db = SessionLocal()
try:
    now = datetime.now(timezone.utc)
    started = now - timedelta(seconds=${startedSecondsAgo})
    apero = Apero(
        squad_id=${options.squadId},
        creator_id=${options.creatorId},
        location_name=${JSON.stringify(options.name)},
        latitude=${options.bar.latitude},
        longitude=${options.bar.longitude},
        bar_id=${JSON.stringify(options.bar.id)},
        status=AperoStatus.ACTIVE,
        started_at=started,
        ended_at=started + timedelta(hours=4),
    )
    db.add(apero)
    db.commit()
    print(f'APERO_ID={apero.id}')
finally:
    db.close()
`);
    const match = output.match(/APERO_ID=(\d+)/);
    if (!match) throw new Error(`Création apéro impossible: ${output}`);
    return Number(match[1]);
}

/** Neutralise les bonus de série du join pour isoler le crédit de capture. */
export function resetJoinStreak(userIdValue: number): void {
    runPython(`
from db.database import SessionLocal
from models.user import User
db = SessionLocal()
try:
    user = db.get(User, ${userIdValue})
    user.consecutive_joins = 0
    user.consecutive_declines = 0
    user.consecutive_piscine = 0
    db.commit()
    print('STREAK_RESET')
finally:
    db.close()
`);
}

export function seedEndedVisit(options: {
    squadId: number;
    creatorId: number;
    visitorId: number;
    bar: BarInfo;
    name: string;
}): void {
    runPython(`
from datetime import datetime, timezone, timedelta
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant, AperoStatus, ParticipationStatus
db = SessionLocal()
try:
    now = datetime.now(timezone.utc)
    apero = Apero(
        squad_id=${options.squadId},
        creator_id=${options.creatorId},
        location_name=${JSON.stringify(options.name)},
        latitude=${options.bar.latitude},
        longitude=${options.bar.longitude},
        bar_id=${JSON.stringify(options.bar.id)},
        status=AperoStatus.ENDED,
        started_at=now - timedelta(hours=2),
        ended_at=now - timedelta(hours=1),
    )
    db.add(apero)
    db.flush()
    db.add(AperoParticipant(
        apero_id=apero.id,
        user_id=${options.visitorId},
        status=ParticipationStatus.JOINED,
    ))
    db.commit()
    print('SEEDED')
finally:
    db.close()
`);
}

export function seedCapture(options: {
    userId: number;
    bar: BarInfo;
    revealed: boolean;
}): number {
    const output = runPython(`
from datetime import datetime, timezone
from db.database import SessionLocal
from models.bardex import UserBarCapture
db = SessionLocal()
try:
    now = datetime.now(timezone.utc)
    capture = UserBarCapture(
        user_id=${options.userId},
        bar_id=${JSON.stringify(options.bar.id)},
        reward_pills_awarded=${options.bar.reward_pills},
        trophies_awarded=0,
        revealed_at=now if ${options.revealed ? 'True' : 'False'} else None,
    )
    db.add(capture)
    db.commit()
    print(f'CAPTURE_ID={capture.id}')
finally:
    db.close()
`);
    const match = output.match(/CAPTURE_ID=(\d+)/);
    if (!match) throw new Error(`Création capture impossible: ${output}`);
    return Number(match[1]);
}

/**
 * Supprime uniquement les données créées par la story : apéros/participations
 * des utilisateurs de test (ou de leurs noms), captures, jobs et fichiers
 * dérivés, squads et comptes dédiés. Aucun autre fichier n'est touché.
 */
export function cleanupData(state: CleanupState): void {
    runPython(`
import json, os
from sqlalchemy import or_
from db.database import SessionLocal
from models.user import User
from models.squad import Squad, squad_members
from models.apero import Apero, AperoParticipant
from models.beer_call_job import BeerCallJob
from models.bardex import UserBarCapture
from models.gamification import user_badges, user_skins
usernames = json.loads(${JSON.stringify(JSON.stringify(state.usernames))})
squad_names = json.loads(${JSON.stringify(JSON.stringify(state.squadNames))})
apero_names = json.loads(${JSON.stringify(JSON.stringify(state.aperoNames))})
db = SessionLocal()
try:
    users = db.query(User).filter(User.username.in_(usernames)).all() if usernames else []
    ids = [user.id for user in users]

    apero_filter = Apero.location_name.in_(apero_names)
    job_filter = BeerCallJob.location_name.in_(apero_names)
    if ids:
        apero_filter = or_(apero_filter, Apero.creator_id.in_(ids))
        job_filter = or_(job_filter, BeerCallJob.creator_id.in_(ids))

    aperos = db.query(Apero).filter(apero_filter).all()
    apero_ids = [apero.id for apero in aperos]
    owned = set()
    for apero in aperos:
        if apero.photo_path:
            owned.add(apero.photo_path.lstrip('/'))
    if apero_ids:
        for participant in db.query(AperoParticipant).filter(
            AperoParticipant.apero_id.in_(apero_ids)
        ).all():
            if participant.photo_path:
                owned.add(participant.photo_path.lstrip('/'))
        db.query(AperoParticipant).filter(
            AperoParticipant.apero_id.in_(apero_ids)
        ).delete(synchronize_session=False)
        db.query(Apero).filter(Apero.id.in_(apero_ids)).delete(synchronize_session=False)

    if ids:
        db.query(UserBarCapture).filter(UserBarCapture.user_id.in_(ids)).delete(
            synchronize_session=False)
        db.query(AperoParticipant).filter(
            AperoParticipant.user_id.in_(ids)
        ).delete(synchronize_session=False)

    for job in db.query(BeerCallJob).filter(job_filter).all():
        owned.update({
            f'uploads/jobs/{job.id}.input',
            f'uploads/jobs/{job.id}.tmp',
            f'uploads/aperos/{job.id}.jpg',
        })
        db.delete(job)

    squads = db.query(Squad).filter(Squad.name.in_(squad_names)).all() if squad_names else []
    squad_ids = [squad.id for squad in squads]
    if squad_ids:
        db.execute(squad_members.delete().where(squad_members.c.squad_id.in_(squad_ids)))
        db.query(Squad).filter(Squad.id.in_(squad_ids)).delete(synchronize_session=False)

    if ids:
        db.execute(user_badges.delete().where(user_badges.c.user_id.in_(ids)))
        db.execute(user_skins.delete().where(user_skins.c.user_id.in_(ids)))
        db.execute(squad_members.delete().where(squad_members.c.user_id.in_(ids)))
        db.query(User).filter(User.id.in_(ids)).delete(synchronize_session=False)

    db.commit()

    remaining = set()
    for apero in db.query(Apero).all():
        if apero.photo_path:
            remaining.add(apero.photo_path.lstrip('/'))
    for participant in db.query(AperoParticipant).all():
        if participant.photo_path:
            remaining.add(participant.photo_path.lstrip('/'))
    for relative in owned - remaining:
        if not relative.startswith('uploads/') or '..' in relative:
            continue
        try:
            os.remove('/app/' + relative)
        except FileNotFoundError:
            pass
    print('CLEANED')
finally:
    db.close()
`);
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

export function auth(tokens: Tokens): Record<string, string> {
    return {Authorization: `Bearer ${tokens.accessToken}`};
}

export function userOneAvatar(): Record<string, unknown> {
    const output = runPython(`
import json
from db.database import SessionLocal
from models.user import User
db = SessionLocal()
try:
    user = db.query(User).filter(User.id == 1).one()
    print(json.dumps(user.avatar_config))
finally:
    db.close()
`);
    return JSON.parse(lastJsonLine(output)) as Record<string, unknown>;
}

export async function createUser(request: Api, username: string): Promise<Tokens> {
    const response = await request.post('/api/auth/signup/', {
        data: {username, password: PASSWORD, avatar: userOneAvatar()},
    });
    expect(response.status(), `signup ${username}: ${await response.text()}`).toBe(200);
    const body = await response.json() as {access_token: string; refresh_token: string};
    return {accessToken: body.access_token, refreshToken: body.refresh_token};
}

export async function createSquad(request: Api, tokens: Tokens, name: string): Promise<SquadInfo> {
    const response = await request.post('/api/squads/', {
        headers: auth(tokens),
        data: {name, icon: 'beer', color: '#FFCC00'},
    });
    expect(response.status(), `squad ${name}: ${await response.text()}`).toBe(200);
    return await response.json() as SquadInfo;
}

export async function joinSquad(request: Api, tokens: Tokens, inviteCode: string): Promise<void> {
    const response = await request.post('/api/squads/join', {
        headers: auth(tokens),
        data: {invite_code: inviteCode},
    });
    expect(response.status(), `join ${inviteCode}: ${await response.text()}`).toBe(200);
}

export async function pendingReveals(request: Api, tokens: Tokens): Promise<unknown[]> {
    const response = await request.get('/api/bardex/me/pending-reveals', {headers: auth(tokens)});
    expect(response.ok(), `pending-reveals: ${response.status()}`).toBeTruthy();
    return await response.json() as unknown[];
}

export async function barStats(request: Api, tokens: Tokens, barId: string): Promise<{
    bar_id: string;
    my_visits: number;
    total_visitors: number;
    my_rank: number | null;
    podium: Array<{user_id: number | null; username: string; visits: number}>;
}> {
    const response = await request.get(`/api/bardex/bars/${encodeURIComponent(barId)}/stats`, {
        headers: auth(tokens),
    });
    expect(response.ok(), `stats ${barId}: ${response.status()}`).toBeTruthy();
    return await response.json() as {
        bar_id: string;
        my_visits: number;
        total_visitors: number;
        my_rank: number | null;
        podium: Array<{user_id: number | null; username: string; visits: number}>;
    };
}

export async function waitForJobTerminal(
    request: Api,
    tokens: Tokens,
    squadId: number,
    jobId: string,
): Promise<void> {
    await expect.poll(async () => {
        const response = await request.get(
            `/api/squads/${squadId}/beer-calls/jobs/${jobId}`,
            {headers: auth(tokens)},
        );
        if (!response.ok()) return `http-${response.status()}`;
        return (await response.json() as {status: string}).status;
    }, {timeout: 90_000}).toBe('succeeded');
}

/* ------------------------------------------------------------------ */
/* Parcours UI                                                         */
/* ------------------------------------------------------------------ */

export async function openDashboard(page: Page, squadId: number): Promise<void> {
    await page.goto(`/squad/${squadId}`);
    await expect(page.locator('[data-bottom-nav]')).toBeVisible({timeout: 30_000});
}

/** Le bouton « Me recentrer » apparaît quand le fixed GPS live est disponible. */
export async function waitForFix(page: Page): Promise<void> {
    await expect(page.getByRole('button', {name: 'Me recentrer'})).toBeVisible({timeout: 30_000});
}

export async function openCreateModal(page: Page): Promise<Locator> {
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', {name: "Lancer l'apéro"}).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({name: 'bardex-e2e.png', mimeType: 'image/png', buffer: PNG});
    const dialog = page.getByRole('dialog', {name: "Valider l'Apéro"});
    await expect(dialog).toBeVisible({timeout: 15_000});
    return dialog;
}

/**
 * Combobox APG : saisie, liste ouverte, option active annoncée par
 * `aria-activedescendant`, sélection au clavier (Enter).
 */
export async function chooseBar(dialog: Locator, barName: string): Promise<void> {
    const combo = dialog.getByRole('combobox');
    await combo.focus();
    await combo.fill(barName);
    await expect(combo).toHaveAttribute('aria-expanded', 'true');
    await expect(combo).toHaveAttribute('aria-activedescendant', /-option-0$/);
    await combo.press('ArrowDown');
    await combo.press('ArrowUp');
    // Vérifier l'option effectivement active avant de la choisir au clavier.
    const activeOption = dialog.locator('[role="option"][aria-selected="true"]');
    await expect(activeOption).toHaveCount(1);
    await expect(activeOption).toContainText(barName);
    await combo.press('Enter');
    await expect(dialog.getByRole('listbox')).toHaveCount(0);
    await expect(dialog.getByText(barName, {exact: true})).toBeVisible();
}

export async function submitCreateModal(dialog: Locator): Promise<void> {
    await dialog.getByRole('button', {name: /LANCER L'APPEL/}).click();
    await expect(dialog).toHaveCount(0, {timeout: 90_000});
}

export async function expectNoRevealOverlay(page: Page): Promise<void> {
    await expect(page.getByRole('dialog', {name: /Nouveau bar détecté|Carte débloquée/}))
        .toHaveCount(0);
}

/** Brise le sceau et attend la phase révélée (tuiles, podium, BAR-DEX). */
export async function breakSeal(page: Page, bar: BarInfo): Promise<Locator> {
    const overlay = page.getByRole('dialog', {name: /Nouveau bar détecté|Carte débloquée/});
    await expect(overlay).toBeVisible({timeout: 45_000});
    await page.getByRole('button', {name: `Ouvrir la carte scellée du bar ${bar.name}`}).click();
    await expect(page.getByRole('heading', {name: 'Carte débloquée !'})).toBeVisible({
        timeout: 15_000,
    });
    return overlay;
}

/**
 * Trace l'apparition de la couche de vol (`z-[300]`) à travers la navigation en
 * mémorisant le flag dans `sessionStorage` (le `window` est réinitialisé).
 */
export async function watchFlightLayer(page: Page): Promise<void> {
    await page.evaluate(() => {
        try {
            sessionStorage.removeItem('__bardex_flight_seen');
        } catch {
            // Stockage optionnel : le test échouera sur la lecture du flag.
        }
        const flightPresent = () =>
            Array.from(document.querySelectorAll('div')).some((element) => {
                const className = typeof element.className === 'string' ? element.className : '';
                const style = element.style;
                return className.includes('pointer-events-none')
                    && className.includes('z-[300]')
                    && style.left !== ''
                    && style.top !== ''
                    && style.width !== ''
                    && style.height !== '';
            });
        if (flightPresent()) sessionStorage.setItem('__bardex_flight_seen', '1');
        const observer = new MutationObserver(() => {
            if (flightPresent()) sessionStorage.setItem('__bardex_flight_seen', '1');
        });
        observer.observe(document.body, {childList: true, subtree: true});
    });
}

export async function flightLayerWasSeen(page: Page): Promise<boolean> {
    return page.evaluate(() => {
        try {
            return sessionStorage.getItem('__bardex_flight_seen') === '1';
        } catch {
            return true;
        }
    });
}

/** Bouton 🃏 : la carte vole jusqu'à l'inspecteur et l'URL porte `card=<bar_id>`. */
export async function addToBardex(page: Page, bar: BarInfo, watchReducedMotion = false): Promise<void> {
    if (watchReducedMotion) await watchFlightLayer(page);
    await page.getByRole('button', {name: 'Ajouter à mon Bardex'}).click();
    await page.waitForURL(
        (url) => url.pathname === '/profile'
            && url.searchParams.get('tab') === 'bardex'
            && url.searchParams.get('card') === bar.id,
        {timeout: 20_000},
    );
    if (watchReducedMotion) {
        expect(await flightLayerWasSeen(page), 'vol exécuté en reduced-motion').toBe(false);
    }
    await expect(page.getByRole('region', {name: 'Mon Bardex'})).toBeVisible({timeout: 20_000});
    await expect(page.getByRole('region', {name: `Carte ${bar.name}`})).toBeVisible({
        timeout: 20_000,
    });
}

export async function searchCard(page: Page, text: string): Promise<void> {
    const search = page.getByLabel('Rechercher une carte');
    await expect(search).toBeVisible({timeout: 20_000});
    await search.fill(text);
}

export async function selectCapturedCard(page: Page, name: string): Promise<Locator> {
    const item = page.getByRole('button', {name: `Voir la carte ${name}`});
    await expect(item).toBeVisible({timeout: 15_000});
    await item.click();
    const section = page.getByRole('region', {name: `Carte ${name}`});
    await expect(section).toBeVisible({timeout: 15_000});
    return section;
}

/** Carte non capturée : ciblée par son libellé exact (dex_num), sans `.first()`. */
export async function selectLockedCard(page: Page, name: string, dexNum: string): Promise<Locator> {
    const item = page.getByRole('button', {
        name: `Sélectionner la carte non capturée numéro ${dexNum}`,
        exact: true,
    });
    await expect(item).toBeVisible({timeout: 15_000});
    await item.click();
    const section = page.getByRole('region', {name: `Carte ${name}`});
    await expect(section).toBeVisible({timeout: 15_000});
    return section;
}

export async function flipCard(section: Locator): Promise<void> {
    // Le libellé accessible change après retournement : un locator par nom
    // deviendrait insoluble et la retentative expirerait. `aria-pressed` reste
    // stable et discrimine le verso.
    const button = section.locator('button[aria-pressed]');
    await expect(button).toHaveCount(1);
    await button.focus();
    await button.press('Enter');
    // Un glissement vient de poser une garde anti-clic de 350 ms : une première
    // tentative peut être avalée. On retente après l'état, sans délai arbitraire.
    try {
        await expect(button).toHaveAttribute('aria-pressed', 'true', {timeout: 1_500});
    } catch {
        await button.focus();
        await button.press('Enter');
    }
    await expect(button).toHaveAttribute('aria-pressed', 'true', {timeout: 10_000});
    await expect(section.getByText('PODIUM PILIERS').first()).toBeVisible({timeout: 10_000});
}

/** Long press MapLibre réel (même chemin que la recette). */
export async function openScheduleModal(page: Page): Promise<Locator> {
    await page.waitForFunction(
        () => Boolean((window as {__beercallMap?: unknown}).__beercallMap),
        {timeout: 30_000},
    );
    await page.evaluate(() => {
        const map = (window as {
            __beercallMap?: {
                fire: (type: string, event: unknown) => void;
                getLayer?: (id: string) => unknown;
                queryRenderedFeatures?: (point: [number, number], options: {layers: string[]}) => unknown[];
            };
        }).__beercallMap;
        if (!map) throw new Error('Carte MapLibre absente');
        const layers = ['apero-totems', 'snap-avatars', 'snap-labels']
            .filter((id) => map.getLayer?.(id));
        const candidates: Array<[number, number]> = [[40, 200], [120, 260], [200, 300], [280, 320]];
        const point = candidates.find((candidate) =>
            !layers.length || (map.queryRenderedFeatures?.(candidate, {layers}) ?? []).length === 0) ?? [200, 300];
        map.fire('mousedown', {
            point: {x: point[0], y: point[1]},
            lngLat: {lng: -0.573, lat: 44.873, toArray: () => [-0.573, 44.873]},
            originalEvent: {target: document.body, touches: undefined},
        });
    });
    const dialog = page.getByRole('dialog', {name: "Programmer l'Apéro"});
    // Le maintien MapLibre se déclenche après 700 ms : on attend l'état, pas un délai.
    await expect(dialog).toBeVisible({timeout: 10_000});
    return dialog;
}

export async function scheduleInBar(
    page: Page,
    dialog: Locator,
    bar: BarInfo,
    name: string,
): Promise<void> {
    await chooseBar(dialog, bar.name);
    await dialog.getByPlaceholder(APERO_PLACEHOLDER).fill(name);
    const local = await page.evaluate(() => {
        const future = new Date(Date.now() + 3_600_000);
        const pad = (value: number) => String(value).padStart(2, '0');
        return `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}`
            + `T${pad(future.getHours())}:${pad(future.getMinutes())}`;
    });
    await dialog.locator('input[type="datetime-local"]').fill(local);
    await dialog.getByRole('button', {name: /PROGRAMMER/}).click();
    await expect(dialog).toHaveCount(0, {timeout: 20_000});
}

/** Carte programmée → démarrage réel avec photo. */
export async function startScheduled(page: Page, name: string): Promise<void> {
    const card = page.locator('div')
        .filter({hasText: name})
        .filter({has: page.getByRole('button', {name: /Lancer/})})
        .last();
    await expect(card).toBeVisible({timeout: 20_000});
    const chooserPromise = page.waitForEvent('filechooser');
    await card.getByRole('button', {name: /Lancer/}).click();
    await (await chooserPromise).setFiles({name: 'bardex-e2e.png', mimeType: 'image/png', buffer: PNG});
    const dialog = page.getByRole('dialog', {name: "Démarrer l'Apéro"});
    await expect(dialog).toBeVisible({timeout: 15_000});
    await dialog.getByRole('button', {name: /LANCER L'APPEL/}).click();
    await expect(dialog).toHaveCount(0, {timeout: 90_000});
}

/** Carte active → participation Bar avec photo. */
export async function joinActive(page: Page, name: string): Promise<void> {
    const card = page.locator('div')
        .filter({hasText: name})
        .filter({has: page.getByRole('button', {name: /Répondre/})})
        .last();
    await expect(card).toBeVisible({timeout: 20_000});
    await card.getByRole('button', {name: /Répondre/}).click();
    await expect(page.getByRole('heading', {name: 'Appel aux armes !'})).toBeVisible({
        timeout: 10_000,
    });
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', {name: /J'y Vais/}).click();
    await (await chooserPromise).setFiles({name: 'bardex-e2e.png', mimeType: 'image/png', buffer: PNG});
    await expect(page.getByRole('heading', {name: 'Prouve-le !'})).toBeVisible({timeout: 10_000});
    await page.getByRole('button', {name: /VALIDATION IA/}).click();
    await expect(page.getByRole('heading', {name: 'Prouve-le !'})).toHaveCount(0, {
        timeout: 30_000,
    });
}

/* ------------------------------------------------------------------ */
/* E1 — création immédiate dans un bar + révélation + Bardex            */
/* ------------------------------------------------------------------ */

