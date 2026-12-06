/**
 * Bardex — parcours E2E de la recette validée (plan-bardex, phase 7).
 *
 * Cinq user stories E1–E5, exécutées sur de vrais parcours UI ; les appels API
 * directs ne servent qu'aux compléments prévus par le plan (422/404, idempotence,
 * erreurs de collection) et aux vérifications d'état que l'UI n'expose pas.
 *
 * Données : bars réels de Bordeaux synchronisés au lifespan (coordonnées lues en
 * base, jamais codées en dur), utilisateurs/squads dédiés par story, nettoyage
 * complet en fin de test. Aucun test unitaire, aucun mock de service.
 */
import {randomUUID} from 'node:crypto';
import {test, expect, type Page} from './base';
import {loginAs} from './contextTracker';
import {lastJsonLine, runPython} from './backendState';
import type {APIRequestContext, Locator} from '@playwright/test';

type Api = APIRequestContext;

const PASSWORD = 'E2eBardex2026!';
const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
    'base64',
);
/** Placeholder commun aux deux modales (R7) : les anciens « Ex: Bar Le Central… » n'existent plus. */
const APERO_PLACEHOLDER = 'Ex : Afterwork du vendredi';
let stampSequence = 0;
const stamp = () => `${Date.now().toString(36)}${(stampSequence++).toString(36)}`;

interface BarInfo {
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

interface Tokens {
    accessToken: string;
    refreshToken: string;
}

interface SquadInfo {
    id: number;
    invite_code: string;
}

interface CaptureRow {
    id: number;
    bar_id: string;
    reward_pills_awarded: number;
    trophies_awarded: number;
    revealed_at: string | null;
    captured_at: string;
}

interface JobRow {
    id: string;
    status: string;
    bar_id: string | null;
    location_name: string;
}

interface UserState {
    id: number;
    capsules: number;
    captures: CaptureRow[];
    jobs: JobRow[];
}

interface CleanupState {
    usernames: string[];
    squadNames: string[];
    aperoNames: string[];
}

/** Enregistré par chaque story ; nettoyé après le test, même en cas d'échec. */
let cleanupState: CleanupState | null = null;

test.afterEach(() => {
    if (!cleanupState) return;
    try {
        cleanupData(cleanupState);
    } finally {
        cleanupState = null;
    }
});

/* ------------------------------------------------------------------ */
/* Base de données (conteneur backend)                                 */
/* ------------------------------------------------------------------ */

function readBar(barId: string): BarInfo {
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

function activeBarTotal(city: string): number {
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

function userId(username: string): number {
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

function userState(userIdValue: number): UserState {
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

function aperoState(names: string[]): Array<{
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
function shiftActiveLaunches(userIdValue: number, minutes: number): void {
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

function seedActiveApero(options: {
    squadId: number;
    creatorId: number;
    bar: BarInfo;
    name: string;
}): number {
    const output = runPython(`
from datetime import datetime, timezone, timedelta
from db.database import SessionLocal
from models.apero import Apero, AperoStatus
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
        status=AperoStatus.ACTIVE,
        started_at=now,
        ended_at=now + timedelta(hours=4),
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

function seedEndedVisit(options: {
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

function seedCapture(options: {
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
function cleanupData(state: CleanupState): void {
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

function auth(tokens: Tokens): Record<string, string> {
    return {Authorization: `Bearer ${tokens.accessToken}`};
}

function userOneAvatar(): Record<string, unknown> {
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

async function createUser(request: Api, username: string): Promise<Tokens> {
    const response = await request.post('/api/auth/signup/', {
        data: {username, password: PASSWORD, avatar: userOneAvatar()},
    });
    expect(response.status(), `signup ${username}: ${await response.text()}`).toBe(200);
    const body = await response.json() as {access_token: string; refresh_token: string};
    return {accessToken: body.access_token, refreshToken: body.refresh_token};
}

async function createSquad(request: Api, tokens: Tokens, name: string): Promise<SquadInfo> {
    const response = await request.post('/api/squads/', {
        headers: auth(tokens),
        data: {name, icon: 'beer', color: '#FFCC00'},
    });
    expect(response.status(), `squad ${name}: ${await response.text()}`).toBe(200);
    return await response.json() as SquadInfo;
}

async function joinSquad(request: Api, tokens: Tokens, inviteCode: string): Promise<void> {
    const response = await request.post('/api/squads/join', {
        headers: auth(tokens),
        data: {invite_code: inviteCode},
    });
    expect(response.status(), `join ${inviteCode}: ${await response.text()}`).toBe(200);
}

async function pendingReveals(request: Api, tokens: Tokens): Promise<unknown[]> {
    const response = await request.get('/api/bardex/me/pending-reveals', {headers: auth(tokens)});
    expect(response.ok(), `pending-reveals: ${response.status()}`).toBeTruthy();
    return await response.json() as unknown[];
}

async function barStats(request: Api, tokens: Tokens, barId: string): Promise<{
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

async function waitForJobTerminal(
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

async function openDashboard(page: Page, squadId: number): Promise<void> {
    await page.goto(`/squad/${squadId}`);
    await expect(page.locator('[data-bottom-nav]')).toBeVisible({timeout: 30_000});
}

/** Le bouton « Me recentrer » apparaît quand le fixed GPS live est disponible. */
async function waitForFix(page: Page): Promise<void> {
    await expect(page.getByRole('button', {name: 'Me recentrer'})).toBeVisible({timeout: 30_000});
}

async function openCreateModal(page: Page): Promise<Locator> {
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
async function chooseBar(dialog: Locator, barName: string): Promise<void> {
    const combo = dialog.getByRole('combobox');
    await combo.focus();
    await combo.fill(barName);
    await expect(combo).toHaveAttribute('aria-expanded', 'true');
    await expect(combo).toHaveAttribute('aria-activedescendant', /-option-0$/);
    await combo.press('ArrowDown');
    await combo.press('ArrowUp');
    await combo.press('Enter');
    await expect(dialog.getByRole('listbox')).toHaveCount(0);
    await expect(dialog.getByText(barName, {exact: true})).toBeVisible();
}

async function submitCreateModal(dialog: Locator): Promise<void> {
    await dialog.getByRole('button', {name: /LANCER L'APPEL/}).click();
    await expect(dialog).toHaveCount(0, {timeout: 90_000});
}

async function expectNoRevealOverlay(page: Page): Promise<void> {
    await expect(page.getByRole('dialog', {name: /Nouveau bar détecté|Carte débloquée/}))
        .toHaveCount(0);
}

/** Brise le sceau et attend la phase révélée (tuiles, podium, BAR-DEX). */
async function breakSeal(page: Page, bar: BarInfo): Promise<Locator> {
    const overlay = page.getByRole('dialog', {name: /Nouveau bar détecté|Carte débloquée/});
    await expect(overlay).toBeVisible({timeout: 45_000});
    await page.getByRole('button', {name: `Ouvrir la carte scellée du bar ${bar.name}`}).click();
    await expect(page.getByRole('heading', {name: 'Carte débloquée !'})).toBeVisible({
        timeout: 15_000,
    });
    return overlay;
}

/** Bouton 🃏 : la carte vole jusqu'à l'inspecteur et l'URL porte `card=<bar_id>`. */
async function addToBardex(page: Page, bar: BarInfo): Promise<void> {
    await page.getByRole('button', {name: 'Ajouter à mon Bardex'}).click();
    await page.waitForURL(
        (url) => url.pathname === '/profile'
            && url.searchParams.get('tab') === 'bardex'
            && url.searchParams.get('card') === bar.id,
        {timeout: 20_000},
    );
    await expect(page.getByRole('region', {name: 'Mon Bardex'})).toBeVisible({timeout: 20_000});
    await expect(page.getByRole('region', {name: `Carte ${bar.name}`})).toBeVisible({
        timeout: 20_000,
    });
}

async function searchCard(page: Page, text: string): Promise<void> {
    const search = page.getByLabel('Rechercher une carte');
    await expect(search).toBeVisible({timeout: 20_000});
    await search.fill(text);
}

async function selectCard(page: Page, name: string, captured: boolean): Promise<Locator> {
    const item = captured
        ? page.getByRole('button', {name: `Voir la carte ${name}`})
        : page.getByRole('button', {name: /Sélectionner la carte non capturée/}).first();
    await expect(item).toBeVisible({timeout: 15_000});
    await item.click();
    const section = page.getByRole('region', {name: `Carte ${name}`});
    await expect(section).toBeVisible({timeout: 15_000});
    return section;
}

async function flipCard(section: Locator, name: string): Promise<void> {
    const button = section.getByRole('button', {name: `Afficher le verso de la carte ${name}`});
    await button.click();
    // Un glissement vient de poser une garde anti-clic de 350 ms : une première
    // tentative peut être avalée. On retente après l'état, sans délai arbitraire.
    try {
        await expect(button).toHaveAttribute('aria-pressed', 'true', {timeout: 1_500});
    } catch {
        await button.click();
    }
    await expect(button).toHaveAttribute('aria-pressed', 'true', {timeout: 10_000});
    await expect(section.getByText('PODIUM PILIERS').first()).toBeVisible({timeout: 10_000});
}

/** Long press MapLibre réel (même chemin que la recette). */
async function openScheduleModal(page: Page): Promise<Locator> {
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

async function scheduleInBar(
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
async function startScheduled(page: Page, name: string): Promise<void> {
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
async function joinActive(page: Page, name: string): Promise<void> {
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

test.describe('Bardex — recette phase 7', () => {
    test('E1 - apéro immédiat au bar : combobox, sceau, tuiles, vol, inspecteur, tilt et verso', async ({
        page,
        request,
    }) => {
        test.setTimeout(120_000);
        const suffix = stamp();
        const username = `E2EBx1${suffix}`;
        const squadName = `E2E Bardex E1 ${suffix}`;
        const aperoName = `E2E Bardex E1 apéro ${suffix}`;
        cleanupState = {usernames: [username], squadNames: [squadName], aperoNames: [aperoName]};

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
        // Création (+70) + capture du bar, une seule fois.
        expect(state.capsules - initial.capsules).toBe(70 + bar.reward_pills);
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
        expect(box).not.toBeNull();
        if (!box) return;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + 64, box.y + box.height / 2 - 24, {steps: 6});
        const tilt = page.locator('div.cursor-grab').first();
        await expect.poll(async () => await tilt.evaluate((element) => element.style.transform))
            .toMatch(/rotateX\(.+rotateY\(/);
        await page.mouse.up();
        await expect(flip).toHaveAttribute('aria-pressed', 'false');

        await flipCard(section, bar.name);
        await expect(section.getByRole('button', {name: `Afficher le recto de la carte ${bar.name}`}))
            .toHaveAttribute('aria-pressed', 'true');
        await expect(section.getByText('PODIUM PILIERS').first()).toBeVisible();
        await expect(section.getByText('👑 MAIRE').first()).toBeVisible();
    });

    /* -------------------------------------------------------------- */
    /* E2 — bar hors zone, sans lieu, 422/404 et idempotence            */
    /* -------------------------------------------------------------- */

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
        cleanupState = {
            usernames: [username, idemUser],
            squadNames: [squadName, idemSquadName],
            aperoNames: [aperoName, idemName],
        };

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
        await expectNoRevealOverlay(page);

        const after = userState(id);
        expect(after.captures).toHaveLength(0);
        expect(after.capsules - initial.capsules).toBe(70);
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

    /* -------------------------------------------------------------- */
    /* E3 — programmé dans un bar, start/join et podium restreint       */
    /* -------------------------------------------------------------- */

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
        const aperoName = `E2E Bardex E3 apéro ${suffix}`;
        const outsiderVisit = `E2E Bardex E3 anonyme ${suffix}`;
        cleanupState = {
            usernames: [owner, starter, joiner, outsider],
            squadNames: [squadName],
            aperoNames: [aperoName, outsiderVisit],
        };

        const bar = readBar('cambridge-arms');
        const nearGps = {latitude: bar.latitude + 0.0008, longitude: bar.longitude};

        const ownerTokens = await createUser(request, owner);
        const starterTokens = await createUser(request, starter);
        const joinerTokens = await createUser(request, joiner);
        await createUser(request, outsider);
        const squad = await createSquad(request, ownerTokens, squadName);
        await joinSquad(request, starterTokens, squad.invite_code);
        await joinSquad(request, joinerTokens, squad.invite_code);
        const outsiderId = userId(outsider);
        const ownerId = userId(owner);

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

        // Un visiteur hors squad visite le même bar via un autre apéro terminé.
        seedEndedVisit({squadId: squad.id, creatorId: ownerId, visitorId: outsiderId, bar, name: outsiderVisit});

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
        const section = await selectCard(page, bar.name, false);
        await flipCard(section, bar.name);
        await expect(section.getByText(starter, {exact: true})).toBeVisible();
        await expect(section.getByText(joiner, {exact: true})).toBeVisible();
        await expect(section.getByText('Anonyme', {exact: true})).toBeVisible();
    });

    /* -------------------------------------------------------------- */
    /* E4 — marathon R8 : deux bars, délai 1 h, même bar, capture unique */
    /* -------------------------------------------------------------- */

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
        cleanupState = {
            usernames: [owner, friend, witness],
            squadNames: [squadName, secondSquadName],
            aperoNames: [nameA, nameB, nameJoinB, nameReloadA, nameCooldownC],
        };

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
        seedActiveApero({
            squadId: secondSquad.id,
            creatorId: witnessId,
            bar: barB,
            name: nameJoinB,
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

    /* -------------------------------------------------------------- */
    /* E5 — profil d'autrui, masquage, filtres, reduced motion, erreurs */
    /* -------------------------------------------------------------- */

    test('E5 - Bardex d’un ami en lecture seule, filtres, avatar, reduced motion et erreurs API', async ({
        page,
        request,
    }) => {
        test.setTimeout(150_000);
        const suffix = stamp();
        const viewer = `E2EBx5v${suffix}`;
        const friendName = `E2EBx5f${suffix}`;
        cleanupState = {usernames: [viewer, friendName], squadNames: [], aperoNames: []};

        const capturedBar = readBar('la-solera');
        const maskedBar = readBar('a-cocktail-collective');
        const replayBar = readBar('le-brixton');
        const total = activeBarTotal(capturedBar.city);

        const viewerTokens = await createUser(request, viewer);
        await createUser(request, friendName);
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
        let section = await selectCard(page, capturedBar.name, true);
        await expect(section.getByRole('img', {name: `Illustration de la carte ${capturedBar.name}`}))
            .toBeVisible();
        await expect(section.getByText(/TES VIS\./).first()).toBeVisible();
        await expect(section.getByText(/SOL\./).first()).toBeVisible();
        await expect(section.getByRole('button', {name: 'Ajouter à mon Bardex'})).toHaveCount(0);

        // Carte non capturée : silhouette et champs masqués.
        await searchCard(page, maskedBar.name);
        section = await selectCard(page, maskedBar.name, false);
        await expect(section.getByText('???', {exact: true}).first()).toBeVisible();
        await expect(section.locator('img[alt^="Illustration de la carte"]')).toHaveCount(0);
        await expect(section.getByText(`Illustration non dévoilée du bar ${maskedBar.name}`, {exact: true}))
            .toHaveCount(1);

        // Filtres : rareté + statut, réinitialisation et état vide.
        await page.getByRole('button', {name: /^Filtres/}).click();
        const filters = page.getByRole('region', {name: 'Filtres du Bardex'});
        await expect(filters).toBeVisible();
        await filters.getByRole('button', {name: /^Légendaire \d+$/}).click();
        await filters.getByRole('button', {name: /^Capturées \d+$/}).click();
        await expect(filters.getByText(/^1 carte$/)).toBeVisible();
        await filters.getByRole('button', {name: 'Réinitialiser'}).click();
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
        if (canvasBox) {
            await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
            await page.mouse.down();
            await page.mouse.move(
                canvasBox.x + canvasBox.width / 2 + 80,
                canvasBox.y + canvasBox.height / 2,
                {steps: 6},
            );
            await page.mouse.up();
        }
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
        await addToBardex(page, replayBar);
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

