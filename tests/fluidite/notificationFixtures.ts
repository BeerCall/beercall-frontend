import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {APIRequestContext, Browser, BrowserContext, Page} from '@playwright/test';
import {BACKEND_CONTAINER} from './backendState';
import {loginAs} from './contextTracker';
import {assertReleaseIsolation} from './releaseIsolation';

export const SQUAD_ID = 2;
export const TEST_PASSWORD = 'FluiditeTest2026!';
export const PASSWORD = TEST_PASSWORD;

export interface UserSnapshot {
    username: string;
    id: number;
    push_token: string | null;
}

export interface MembershipSnapshot {
    username: string;
    member: boolean;
}

export interface AperoFixture {
    aperoId: number;
    ownerId: number;
    ownerUsername: string;
    photoPath: string;
    location: string;
}

export interface EventRecord {
    id: string;
    payload: Record<string, unknown>;
    dispatched_at: string | null;
}

export interface SinkRecord {
    token: string;
    event_id: string;
    message: {title: string; body: string};
    data: Record<string, string>;
}

export interface ConsumerState {
    service: string;
    id: string;
    running: boolean;
    health: string;
    exitCode: number;
    restartCount: number;
}

export type SinkMode = 'accepted' | 'rejected_unregistered' | 'rejected_invalid_request'
    | 'pending_authorization' | 'pending_firebase_error' | 'http_error'
    | 'invalid_json' | 'unknown_status' | 'timeout';

function pyJson(value: unknown): string {
    return JSON.stringify(JSON.stringify(value));
}

function pyString(value: string): string {
    return JSON.stringify(value);
}

function lastLine(output: string): string {
    const lines = output.trim().split(/\r?\n/).filter(Boolean);
    return lines[lines.length - 1];
}

function boundedPython(script: string): string {
    try {
        return execFileSync('docker', ['exec', '-i', BACKEND_CONTAINER, 'python', '-'], {
            input: script,
            encoding: 'utf8',
            timeout: 15_000,
            maxBuffer: 16 * 1024 * 1024,
            stdio: ['pipe', 'pipe', 'pipe'],
        });
    } catch {
        // Never expose script input, tokens or child stderr in the fixture error.
        throw new Error('Commande Python de fixture en échec ou hors délai');
    }
}

function backendJson(script: string): unknown {
    return JSON.parse(lastLine(boundedPython(script)));
}

export function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function accessToken(request: APIRequestContext, username: string): Promise<string> {
    const response = await request.post('/api/auth/token/', {
        form: {username, password: TEST_PASSWORD},
    });
    if (!response.ok()) throw new Error(`Authentification de fixture refusée pour ${username}`);
    const data = await response.json() as {access_token?: string};
    if (!data.access_token) throw new Error(`Jeton de fixture absent pour ${username}`);
    return data.access_token;
}

export function snapshotUsers(usernames: string[]): UserSnapshot[] {
    return backendJson(`
import json
from db.database import SessionLocal
from models.user import User
names = json.loads(${pyJson(usernames)})
db = SessionLocal()
try:
    rows = db.query(User).filter(User.username.in_(names)).order_by(User.id).all()
    print(json.dumps([
        {'username': user.username, 'id': user.id, 'push_token': user.push_token}
        for user in rows
    ]))
finally:
    db.close()
`) as UserSnapshot[];
}

export function restoreUsers(snapshots: UserSnapshot[]): void {
    if (snapshots.length === 0) return;
    boundedPython(`
import json
from db.database import SessionLocal
from models.user import User
states = json.loads(${pyJson(snapshots)})
db = SessionLocal()
try:
    for state in states:
        user = db.get(User, state['id'])
        if user and user.username == state['username']:
            user.push_token = state['push_token']
    db.commit()
finally:
    db.close()
`);
}

export function setPushTokens(tokens: Record<string, string | null>): void {
    boundedPython(`
import json
from db.database import SessionLocal
from models.user import User
tokens = json.loads(${pyJson(tokens)})
db = SessionLocal()
try:
    for username, token in tokens.items():
        user = db.query(User).filter_by(username=username).one()
        user.push_token = token
    db.commit()
finally:
    db.close()
`);
}

export function snapshotMembership(usernames: string[], squadId: number = SQUAD_ID): MembershipSnapshot[] {
    return backendJson(`
import json
from db.database import SessionLocal
from models.squad import squad_members
names = json.loads(${pyJson(usernames)})
db = SessionLocal()
try:
    rows = db.execute(squad_members.select().where(squad_members.c.squad_id == ${squadId})).all()
    member_names = {row.user_id for row in rows}
    from models.user import User
    users = db.query(User).filter(User.username.in_(names)).all()
    print(json.dumps([
        {'username': user.username, 'member': user.id in member_names}
        for user in users
    ]))
finally:
    db.close()
`) as MembershipSnapshot[];
}

export function setSquadMembership(usernames: string[], member: boolean,
    squadId: number = SQUAD_ID): void {
    boundedPython(`
import json
from db.database import SessionLocal
from models.squad import squad_members
from models.user import User
names = json.loads(${pyJson(usernames)})
db = SessionLocal()
try:
    users = db.query(User).filter(User.username.in_(names)).all()
    for user in users:
        exists = db.execute(
            squad_members.select().where(
                squad_members.c.user_id == user.id,
                squad_members.c.squad_id == ${squadId},
            )
        ).first() is not None
        if ${member ? 'True' : 'False'} and not exists:
            db.execute(squad_members.insert().values(user_id=user.id, squad_id=${squadId}))
        if not ${member ? 'True' : 'False'} and exists:
            db.execute(squad_members.delete().where(
                squad_members.c.user_id == user.id,
                squad_members.c.squad_id == ${squadId},
            ))
    db.commit()
finally:
    db.close()
`);
}

export function restoreMembership(snapshots: MembershipSnapshot[], squadId: number = SQUAD_ID): void {
    for (const snapshot of snapshots) {
        setSquadMembership([snapshot.username], snapshot.member, squadId);
    }
}

export function createDiscussionApero(label: string, ownerUsername: string): AperoFixture {
    return backendJson(`
import json, uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path
from PIL import Image, ImageDraw
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant, AperoStatus, ParticipationStatus
from models.user import User
owner = None
photo_path = f"uploads/aperos/e2e-notify-{uuid.uuid4().hex}.png"
db = SessionLocal()
try:
    owner = db.query(User).filter_by(username=${pyString(ownerUsername)}).one()
    now = datetime.now(timezone.utc)
    apero = Apero(
        squad_id=${SQUAD_ID}, creator_id=owner.id,
        location_name=${pyString(label)},
        latitude=48.8566, longitude=2.3522, status=AperoStatus.ACTIVE,
        started_at=now, ended_at=now + timedelta(hours=4),
    )
    db.add(apero)
    db.flush()
    db.add(AperoParticipant(
        apero_id=apero.id, user_id=owner.id, status=ParticipationStatus.JOINED,
        photo_path=photo_path, created_at=now,
    ))
    image = Image.new('RGB', (240, 320), (90, 140, 70))
    ImageDraw.Draw(image).rectangle((24, 24, 216, 296), outline=(255, 255, 255), width=6)
    image.save('/app/' + photo_path, 'PNG')
    db.commit()
    print(json.dumps({
        'aperoId': apero.id, 'ownerId': owner.id, 'ownerUsername': owner.username,
        'photoPath': photo_path, 'location': apero.location_name,
    }))
except Exception:
    db.rollback()
    Path('/app/' + photo_path).unlink(missing_ok=True)
    raise
finally:
    db.close()
`) as AperoFixture;
}

export function cleanupDiscussionFixtures(aperoIds: number[], photoPaths: string[],
    eventIds: string[]): void {
    if (aperoIds.length === 0 && eventIds.length === 0) return;
    boundedPython(`
import json, os
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant
from models.photo_comment import ProofPhotoComment
from models.realtime_event import RealtimeEvent
apero_ids = json.loads(${pyJson(aperoIds)})
photo_paths = json.loads(${pyJson(photoPaths)})
event_ids = json.loads(${pyJson(eventIds)})
db = SessionLocal()
try:
    events = db.query(RealtimeEvent).all()
    for event in events:
        payload = event.payload or {}
        if str(event.id) in event_ids or payload.get('beer_call_id') in apero_ids:
            db.delete(event)
    db.query(ProofPhotoComment).filter(ProofPhotoComment.apero_id.in_(apero_ids)).delete(synchronize_session=False)
    db.query(AperoParticipant).filter(AperoParticipant.apero_id.in_(apero_ids)).delete(synchronize_session=False)
    db.query(Apero).filter(Apero.id.in_(apero_ids)).delete(synchronize_session=False)
    db.commit()
    for relative in photo_paths:
        try:
            os.remove('/app/' + relative)
        except FileNotFoundError:
            pass
finally:
    db.close()
`);
}

export function eventForComment(commentId: number, action: 'CREATE' | 'DELETE' = 'CREATE'): EventRecord {
    return backendJson(`
import json
from db.database import SessionLocal
from models.realtime_event import RealtimeEvent
db = SessionLocal()
try:
    found = None
    for event in db.query(RealtimeEvent).order_by(RealtimeEvent.created_at.desc()).all():
        payload = event.payload or {}
        if payload.get('comment_id') == ${commentId} and payload.get('type') == 'PHOTO_COMMENT' \
                and payload.get('action') == ${pyString(action)}:
            found = {
                'id': str(event.id), 'payload': payload,
                'dispatched_at': event.dispatched_at.isoformat() if event.dispatched_at else None,
            }
            break
    if found is None:
        raise LookupError('Événement de commentaire introuvable')
    print(json.dumps(found))
finally:
    db.close()
`) as EventRecord;
}

export function eventForId(eventId: string): EventRecord {
    return backendJson(`
import json, uuid
from db.database import SessionLocal
from models.realtime_event import RealtimeEvent
db = SessionLocal()
try:
    event = db.get(RealtimeEvent, uuid.UUID(${pyString(eventId)}))
    if event is None:
        raise LookupError('Événement introuvable')
    print(json.dumps({
        'id': str(event.id), 'payload': event.payload or {},
        'dispatched_at': event.dispatched_at.isoformat() if event.dispatched_at else None,
    }))
finally:
    db.close()
`) as EventRecord;
}

export async function waitForEventDispatched(eventId: string, timeoutMs: number = 30_000): Promise<EventRecord> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const event = eventForId(eventId);
        if (event.dispatched_at) return event;
        await sleep(150);
    }
    throw new Error('Événement non acquitté dans le délai borné');
}

export function commentPath(aperoId: number, ownerId: number): string {
    return `/api/squads/${SQUAD_ID}/beer-calls/bc_${aperoId}/photos/u_${ownerId}/comments`;
}

export function deleteCommentPath(aperoId: number, commentId: number): string {
    return `/api/squads/${SQUAD_ID}/beer-calls/bc_${aperoId}/comments/${commentId}`;
}

export async function postComment(request: APIRequestContext, accessTokenValue: string,
    apero: AperoFixture, content: string): Promise<{id: number; status: number}> {
    const response = await request.post(commentPath(apero.aperoId, apero.ownerId), {
        headers: {Authorization: `Bearer ${accessTokenValue}`},
        data: {content},
    });
    if (response.status() !== 201) throw new Error(`Commentaire refusé (${response.status()})`);
    const body = await response.json() as {id?: number};
    if (!body.id) throw new Error('Identifiant de commentaire absent');
    return {id: body.id, status: response.status()};
}

export async function deleteComment(request: APIRequestContext, accessTokenValue: string,
    apero: AperoFixture, commentId: number): Promise<number> {
    const response = await request.delete(deleteCommentPath(apero.aperoId, commentId), {
        headers: {Authorization: `Bearer ${accessTokenValue}`},
    });
    return response.status();
}

export function payloadRecipients(event: EventRecord): number[] {
    const value = event.payload.push_recipients;
    if (!Array.isArray(value)) throw new Error('Destinataires absents du payload');
    return value.filter((item): item is number => typeof item === 'number');
}

export function payloadField<T>(event: EventRecord, key: string): T | undefined {
    return event.payload[key] as T | undefined;
}

function sinkRequest(method: 'GET' | 'POST', pathname: string, body?: unknown): {status: number; body: unknown} {
    const script = `
import json, os, urllib.request, urllib.error
secret = os.environ.get('PUSH_SINK_SECRET')
if not secret:
    print(json.dumps({'status': 0, 'body': {'error': 'missing_secret'}}))
    raise SystemExit(0)
data = None
if ${method === 'GET' ? 'False' : 'True'}:
    data = ${body === undefined ? '"{}"' : pyJson(body)}.encode()
request = urllib.request.Request(
    'http://notification-sink:8766' + ${pyString(pathname)}, data=data, method=${pyString(method)},
    headers={'Authorization': 'Bearer ' + secret, 'Content-Type': 'application/json', 'Accept': 'application/json'},
)
try:
    with urllib.request.urlopen(request, timeout=5) as response:
        raw = response.read(2 * 1024 * 1024 + 1)
        if len(raw) > 2 * 1024 * 1024:
            print(json.dumps({'status': response.status, 'body': {'error': 'response_too_large'}}))
        else:
            print(json.dumps({'status': response.status, 'body': json.loads(raw.decode('utf-8'))}))
except urllib.error.HTTPError as error:
    raw = error.read(65536)
    try:
        parsed = json.loads(raw.decode('utf-8'))
    except Exception:
        parsed = {'error': 'unparseable'}
    print(json.dumps({'status': error.code, 'body': parsed}))
except Exception as error:
    print(json.dumps({'status': 0, 'body': {'error': type(error).__name__}}))
`;
    return JSON.parse(lastLine(boundedPython(script))) as {status: number; body: unknown};
}

export function setSinkScenario(token: string, mode: SinkMode, delayMs: number = 0): void {
    const result = sinkRequest('POST', '/scenario', {token, mode, delay_ms: delayMs});
    if (result.status !== 200) throw new Error(`Scénario sink refusé (${result.status})`);
}

export async function readSinkRecords(): Promise<SinkRecord[]> {
    let lastError = 'records_unavailable';
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const result = sinkRequest('GET', '/records');
        if (result.status === 200) {
            const body = result.body as {records?: SinkRecord[]};
            if (Array.isArray(body.records)) return body.records;
            throw new Error('Réponse /records invalide');
        }
        const error = (result.body as {error?: string}).error ?? lastError;
        if (result.status === 503 && error === 'records_busy') {
            lastError = error;
            await sleep(150);
            continue;
        }
        if (result.status === 503 && (error === 'capture_incomplete' || error === 'records_full')) {
            throw new Error(`Capture push inexploitable: ${error}`);
        }
        throw new Error(`Lecture /records refusée (${result.status})`);
    }
    throw new Error(`Lecture /records indisponible: ${lastError}`);
}

export function recordsForEvent(records: SinkRecord[], eventId: string): SinkRecord[] {
    return records.filter((record) => record.event_id === eventId);
}

export function tokensForEvent(records: SinkRecord[], eventId: string): string[] {
    return recordsForEvent(records, eventId).map((record) => record.token);
}

export async function waitForRecords(predicate: (records: SinkRecord[]) => boolean,
    timeoutMs: number = 30_000): Promise<SinkRecord[]> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const records = await readSinkRecords();
        if (predicate(records)) return records;
        await sleep(150);
    }
    throw new Error('Tentatives de capture attendues absentes dans le délai borné');
}

function inspectState(containerId: string): {state: Record<string, unknown>; restartCount: number} {
    const output = execFileSync('docker', [
        'inspect', '--format', '{{json .State}}|{{.RestartCount}}', containerId,
    ], {encoding: 'utf8', timeout: 10_000}).trim();
    const separator = output.lastIndexOf('|');
    if (separator < 0) throw new Error('État de conteneur illisible');
    const state = JSON.parse(output.slice(0, separator)) as Record<string, unknown>;
    const restartCount = Number(output.slice(separator + 1));
    if (!Number.isInteger(restartCount)) throw new Error('Compteur de redémarrage illisible');
    return {state, restartCount};
}

function projectId(): string {
    const output = execFileSync('docker', [
        'inspect', '--format', '{{index .Config.Labels "com.docker.compose.project"}}', BACKEND_CONTAINER,
    ], {encoding: 'utf8', timeout: 10_000}).trim();
    if (!output) throw new Error('Projet Compose introuvable');
    return output;
}

function serviceContainer(project: string, service: string): string {
    const ids = execFileSync('docker', [
        'ps', '-aq',
        '--filter', `label=com.docker.compose.project=${project}`,
        '--filter', `label=com.docker.compose.service=${service}`,
    ], {encoding: 'utf8', timeout: 10_000}).trim().split(/\r?\n/).filter(Boolean);
    if (ids.length !== 1) throw new Error(`Conteneur ${service} absent ou ambigu`);
    return ids[0];
}

export interface IsolationRefusal {
    case: string;
    message: string;
}

function expectExactRefusal(name: string, expected: string, run: () => void): void {
    let message: string | null = null;
    try {
        run();
    } catch (error) {
        message = error instanceof Error ? error.message : null;
    }
    if (message === null) throw new Error(`Refus d'isolation ${name} absent`);
    if (message !== expected) throw new Error(`Refus d'isolation ${name} inattendu`);
}

function alternateLoopbackUrl(baseURL: string): string {
    const parsed = new URL(baseURL);
    const port = Number(parsed.port || '80');
    const other = port >= 65535 ? 1 : port + 1;
    return `http://127.0.0.1:${other}`;
}

/** Four real, closed refusals before any destructive fixture touches the stack. */
export function assertIsolationRefusals(baseURL: string | undefined): IsolationRefusal[] {
    if (!baseURL) throw new Error('URL de recette absente : baseline non vérifiable');
    const originalBackend = process.env.FLUIDITE_BACKEND_CONTAINER;
    if (!originalBackend) throw new Error('Backend explicite absent : baseline non vérifiable');
    const project = projectId();
    const sink = serviceContainer(project, 'notification-sink');
    const results: IsolationRefusal[] = [];
    const restore = (): void => {
        process.env.FLUIDITE_BACKEND_CONTAINER = originalBackend;
    };
    try {
        delete process.env.FLUIDITE_BACKEND_CONTAINER;
        expectExactRefusal('backend_absent',
            'Recette isolée requise : URL et backend explicites',
            () => assertReleaseIsolation(baseURL));
        restore();
        results.push({case: 'backend_absent',
            message: 'Recette isolée requise : URL et backend explicites'});

        expectExactRefusal('non_loopback',
            'Recette isolée requise : endpoint HTTP loopback uniquement',
            () => assertReleaseIsolation('http://example.invalid:5181'));
        results.push({case: 'non_loopback',
            message: 'Recette isolée requise : endpoint HTTP loopback uniquement'});

        expectExactRefusal('port_mismatch',
            'URL HTTP et backend ne ciblent pas le même projet isolé',
            () => assertReleaseIsolation(alternateLoopbackUrl(baseURL)));
        results.push({case: 'port_mismatch',
            message: 'URL HTTP et backend ne ciblent pas le même projet isolé'});

        process.env.FLUIDITE_BACKEND_CONTAINER = sink;
        expectExactRefusal('wrong_role',
            'Backend hors projet de release E2E jetable',
            () => assertReleaseIsolation(baseURL));
        results.push({case: 'wrong_role',
            message: 'Backend hors projet de release E2E jetable'});
    } finally {
        restore();
    }
    return results;
}

export function sampleConsumers(): ConsumerState[] {
    const project = projectId();
    return ['backend', 'notification-relay-2', 'notification-sink'].map((service) => {
        const id = service === 'backend' ? BACKEND_CONTAINER : serviceContainer(project, service);
        const {state, restartCount} = inspectState(id);
        const health = (state.Health as {Status?: string} | undefined)?.Status ?? 'none';
        return {
            service,
            id,
            running: state.Running === true,
            health,
            exitCode: typeof state.ExitCode === 'number' ? state.ExitCode : -1,
            restartCount,
        };
    });
}

export interface ConsumerWatch {
    assertStable(label: string): ConsumerState[];
}

export function createConsumerWatch(): ConsumerWatch {
    const initial = sampleConsumers();
    return {
        assertStable(label: string): ConsumerState[] {
            const current = sampleConsumers();
            for (const before of initial) {
                const now = current.find((entry) => entry.service === before.service);
                if (!now || now.id !== before.id || !now.running || now.health !== 'healthy'
                    || now.restartCount !== before.restartCount) {
                    throw new Error(`Consommateur ${before.service} non stable (${label})`);
                }
            }
            return current;
        },
    };
}

export function assertNoPrivateFields(frames: Record<string, unknown>[], tokens: string[]): void {
    for (const frame of frames) {
        if (frame.type !== 'PHOTO_COMMENT') continue;
        for (const key of Object.keys(frame)) {
            if (key.startsWith('push_')) throw new Error('Champ privé push_ exposé en WebSocket');
        }
        const serialized = JSON.stringify(frame);
        for (const token of tokens) {
            if (serialized.includes(token)) throw new Error('Token synthétique exposé en WebSocket');
        }
    }
}

export function assertNoPushLeakInLogs(tokens: string[]): void {
    const project = projectId();
    const containers = [
        BACKEND_CONTAINER,
        serviceContainer(project, 'notification-relay-2'),
        serviceContainer(project, 'notification-sink'),
    ];
    for (const container of containers) {
        const result = spawnSync('docker', ['logs', '--tail', '500', container], {
            encoding: 'utf8', timeout: 10_000, maxBuffer: 4 * 1024 * 1024,
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        if (result.error || result.status !== 0) {
            throw new Error('Journaux de capture illisibles ou hors délai');
        }
        const logs = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
        for (const token of tokens) {
            if (logs.includes(token)) throw new Error('Token synthétique exposé dans les logs');
        }
        for (const field of ['push_kind', 'push_recipients', 'push_completed', 'push_rejected']) {
            if (logs.includes(field)) throw new Error('Champ privé push_ exposé dans les logs');
        }
    }
}

export interface DispatchObservation {
    consumer: string;
    event_id: string;
    phase: string;
    outcome: string | null;
    ts: number;
}

export function readDispatchObservations(): DispatchObservation[] {
    const result = backendJson(`
import json, os
directory = os.environ.get('E2E_PUSH_OBSERVER_DIR', '')
if not directory:
    print(json.dumps({'status': 'invalid'}))
    raise SystemExit(0)
expected = [
    os.path.join(directory, 'e2e-push-observer-api.jsonl'),
    os.path.join(directory, 'e2e-push-observer-worker2.jsonl'),
]
if not all(os.path.exists(path) for path in expected):
    print(json.dumps({'status': 'incomplete'}))
    raise SystemExit(0)
items = []
for path in expected:
    with open(path, 'rb') as stream:
        data = stream.read(4 * 1024 * 1024 + 1)
    if len(data) > 4 * 1024 * 1024:
        print(json.dumps({'status': 'invalid'}))
        raise SystemExit(0)
    if not data or not data.endswith(b'\\n'):
        print(json.dumps({'status': 'incomplete'}))
        raise SystemExit(0)
    for line in data.decode('utf-8').splitlines():
        if not line.strip():
            continue
        try:
            items.append(json.loads(line))
        except Exception:
            print(json.dumps({'status': 'invalid'}))
            raise SystemExit(0)
if any(item.get('phase') == 'saturation' for item in items):
    print(json.dumps({'status': 'saturated'}))
    raise SystemExit(0)
print(json.dumps({'status': 'ok', 'items': items}))
`) as {status: string; items?: DispatchObservation[]};
    if (result.status === 'incomplete') throw new Error('observation incomplete');
    if (result.status === 'saturated') throw new Error('observation saturated');
    if (result.status !== 'ok' || !Array.isArray(result.items)) throw new Error('observation invalid');
    return result.items;
}

export async function waitForObservationSources(timeoutMs: number = 15_000): Promise<DispatchObservation[]> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        try {
            return readDispatchObservations();
        } catch (error) {
            if (!(error instanceof Error) || error.message !== 'observation incomplete') throw error;
            await sleep(150);
        }
    }
    throw new Error('Sources d’observation incomplètes ou indisponibles');
}

function contentionObserved(eventId: string, observations: DispatchObservation[]): boolean {
    const relevant = observations.filter((item) => item.event_id === eventId);
    const consumers = ['api', 'worker2'];
    for (const consumer of consumers) {
        const own = relevant.filter((item) => item.consumer === consumer).sort((a, b) => a.ts - b.ts);
        if (!own.some((item) => item.phase === 'enter') || !own.some((item) => item.phase === 'exit')) return false;
    }
    for (const holder of consumers) {
        const other = consumers.find((value) => value !== holder) as string;
        const owner = relevant.filter((item) => item.consumer === holder).sort((a, b) => a.ts - b.ts);
        const skipped = relevant.filter((item) => item.consumer === other && item.phase === 'skip_locked');
        for (const lock of owner.filter((item) => item.phase === 'locked')) {
            const next = owner.find((item) => item.ts > lock.ts
                && ['locked', 'skip_locked', 'exit'].includes(item.phase));
            if (!next) continue;
            if (skipped.some((item) => item.ts > lock.ts && item.ts < next.ts
                && item.ts - lock.ts <= 4_500_000_000)) return true;
        }
    }
    return false;
}

export async function waitForContention(eventId: string, timeoutMs: number = 45_000): Promise<DispatchObservation[]> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        try {
            const observations = readDispatchObservations();
            if (contentionObserved(eventId, observations)) return observations;
        } catch (error) {
            if (!(error instanceof Error) || error.message !== 'observation incomplete') throw error;
        }
        await sleep(150);
    }
    throw new Error('Contention réelle des deux consommateurs non observée');
}

export interface Watcher {
    page: Page;
    frames: Record<string, unknown>[];
    close(label: string): Promise<void>;
}

export async function cleanupIndependent(steps: Array<() => void | Promise<void>>,
    primary: unknown): Promise<void> {
    let cleanupError: unknown = null;
    for (const step of steps) {
        try {
            await step();
        } catch (error) {
            if (cleanupError === null) cleanupError = error;
        }
    }
    if (cleanupError !== null && primary === null) throw cleanupError;
}

async function collectWatcherCoverage(context: BrowserContext, label: string): Promise<void> {
    const coverageDir = process.env.FLUIDITE_COVERAGE_DIR;
    if (!coverageDir) return;
    const safe = label.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 80) || 'watcher';
    const pages = context.pages();
    for (const [pageIndex, page] of pages.entries()) {
        try {
            const snapshots = await page.evaluate(() => {
                const values: Record<string, unknown>[] = [];
                try {
                    const stored = JSON.parse(sessionStorage.getItem('__fluidite_cov_pages__') ?? '[]');
                    if (Array.isArray(stored)) values.push(...stored as Record<string, unknown>[]);
                } catch {
                    // ignore storage
                }
                const current = (window as {__coverage__?: Record<string, unknown>}).__coverage__;
                if (current) values.push(current);
                return values;
            });
            fs.mkdirSync(coverageDir, {recursive: true});
            snapshots.forEach((snapshot, snapshotIndex) => {
                fs.writeFileSync(path.join(coverageDir, `${safe}-watcher-${pageIndex}-${snapshotIndex}.json`),
                    JSON.stringify(snapshot));
            });
        } catch {
            // coverage collection is best effort
        }
    }
}

async function closeWatcherContext(context: BrowserContext, label: string): Promise<void> {
    try {
        await collectWatcherCoverage(context, label);
    } finally {
        await context.close();
    }
}

export async function openWatcher(browser: Browser, request: APIRequestContext,
    username: string, baseURL: string | undefined): Promise<Watcher> {
    if (!baseURL) throw new Error('URL de base du watcher absente');
    let origin: string;
    try {
        const parsed = new URL(baseURL);
        if (parsed.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) {
            throw new Error('hôte');
        }
        origin = parsed.origin;
    } catch {
        throw new Error('URL de base du watcher invalide ou non loopback');
    }
    const context: BrowserContext = await browser.newContext({
        baseURL: origin,
        viewport: {width: 390, height: 844},
        hasTouch: true,
        isMobile: true,
        locale: 'fr-FR',
        timezoneId: 'Europe/Paris',
        geolocation: {latitude: 48.8566, longitude: 2.3522},
        permissions: ['geolocation', 'camera'],
    });
    try {
        const coverageDir = process.env.FLUIDITE_COVERAGE_DIR;
        if (coverageDir) {
            await context.addInitScript((key) => {
                window.addEventListener('beforeunload', () => {
                    try {
                        const coverage = (window as {__coverage__?: Record<string, unknown>}).__coverage__;
                        if (!coverage) return;
                        const stored = JSON.parse(sessionStorage.getItem(key) ?? '[]');
                        const snapshots = Array.isArray(stored) ? stored : [];
                        snapshots.push(coverage);
                        sessionStorage.setItem(key, JSON.stringify(snapshots));
                    } catch {
                        // best effort
                    }
                });
            }, '__fluidite_cov_pages__');
        }
        const page = await context.newPage();
        const frames: Record<string, unknown>[] = [];
        let markReady: () => void = () => undefined;
        const ready = new Promise<void>((resolve) => {
            markReady = resolve;
        });
        page.on('websocket', (socket) => {
            socket.on('framesent', () => markReady());
            socket.on('framereceived', (event) => {
                try {
                    const raw = typeof event.payload === 'string' ? event.payload : event.payload.toString();
                    const parsed = JSON.parse(raw) as unknown;
                    if (parsed && typeof parsed === 'object') frames.push(parsed as Record<string, unknown>);
                } catch {
                    // ignore non-JSON frames
                }
            });
        });
        await loginAs(page, request, username);
        await page.goto(`/squad/${SQUAD_ID}`);
        await page.locator('[data-bottom-nav]').first().waitFor({timeout: 30_000});
        await Promise.race([
            ready,
            (async (): Promise<void> => {
                await sleep(35_000);
                throw new Error('Connexion WebSocket non prête avant le délai borné');
            })(),
        ]);
        return {
            page,
            frames,
            async close(label: string): Promise<void> {
                await closeWatcherContext(context, label);
            },
        };
    } catch (error) {
        try {
            await closeWatcherContext(context, 'watcher-open-failed');
        } catch {
            // preserve the opening error
        }
        throw error;
    }
}

export async function waitForWsFrame(frames: Record<string, unknown>[],
    predicate: (frame: Record<string, unknown>) => boolean, timeoutMs: number = 15_000): Promise<Record<string, unknown>> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const found = frames.find(predicate);
        if (found) return found;
        await sleep(100);
    }
    throw new Error('Trame WebSocket attendue absente');
}

export function insertDeletedBeforeDispatch(apero: AperoFixture, recipientId: number): {commentId: number; eventId: string} {
    return backendJson(`
import json, uuid
from datetime import datetime, timezone, timedelta
from db.database import SessionLocal
from models.photo_comment import ProofPhotoComment
from models.realtime_event import RealtimeEvent
event_id = uuid.uuid4()
db = SessionLocal()
try:
    now = datetime.now(timezone.utc)
    comment = ProofPhotoComment(
        apero_id=${apero.aperoId}, photo_owner_id=${apero.ownerId},
        author_id=${apero.ownerId}, content='E2E deleted before dispatch ' + event_id.hex,
    )
    db.add(comment)
    db.flush()
    payload = {
        'type': 'PHOTO_COMMENT', 'action': 'CREATE',
        'beer_call_id': ${apero.aperoId}, 'photo_owner_id': ${apero.ownerId},
        'comment_id': comment.id,
        'push_kind': 'photo_comment_v1',
        'push_recipients': [${recipientId}],
        'push_completed': [], 'push_rejected': {},
        'push_not_after': (now + timedelta(hours=4)).isoformat(),
        'push_message': {
            'title': 'E2E', 'body': 'E2E',
            'data': {
                'type': 'photo_comment', 'beer_call_id': str(${apero.aperoId}),
                'photo_owner_id': str(${apero.ownerId}), 'comment_id': str(comment.id),
                'event_id': str(event_id),
            },
        },
    }
    db.add(RealtimeEvent(id=event_id, squad_id=${SQUAD_ID}, payload=payload, dispatched_at=now))
    db.commit()
    comment_id = comment.id
    db.query(ProofPhotoComment).filter(ProofPhotoComment.id == comment_id).delete(synchronize_session=False)
    db.commit()
    db.query(RealtimeEvent).filter(RealtimeEvent.id == event_id).update(
        {RealtimeEvent.dispatched_at: None}, synchronize_session=False)
    db.execute(__import__('sqlalchemy').text("SELECT pg_notify('beercall_realtime', '')"))
    db.commit()
    print(json.dumps({'commentId': comment_id, 'eventId': str(event_id)}))
finally:
    db.close()
`) as {commentId: number; eventId: string};
}

export function insertLegacyPhotoCommentEvent(apero: AperoFixture): string {
    return backendJson(`
import json, uuid
from datetime import datetime, timezone
from db.database import SessionLocal
from models.realtime_event import RealtimeEvent
event_id = uuid.uuid4()
db = SessionLocal()
try:
    db.add(RealtimeEvent(
        id=event_id, squad_id=${SQUAD_ID},
        payload={'type': 'PHOTO_COMMENT', 'action': 'CREATE',
                 'beer_call_id': ${apero.aperoId}, 'photo_owner_id': ${apero.ownerId},
                 'comment_id': 1, 'author_id': ${apero.ownerId}},
    ))
    db.execute(__import__('sqlalchemy').text("SELECT pg_notify('beercall_realtime', '')"))
    db.commit()
    print(json.dumps(str(event_id)))
finally:
    db.close()
`) as string;
}

export function addFailureConstraint(marker: string, name: string): void {
    boundedPython(`
from db.database import engine
from sqlalchemy import text
with engine.begin() as connection:
    connection.execute(text(${pyString(`ALTER TABLE proof_photo_comments ADD CONSTRAINT ${name} CHECK (content <> '${marker}')`)}))
print('CONSTRAINT_ADDED')
`);
}

export function dropFailureConstraint(name: string): void {
    boundedPython(`
from db.database import engine
from sqlalchemy import text
with engine.begin() as connection:
    connection.execute(text(${pyString(`ALTER TABLE proof_photo_comments DROP CONSTRAINT IF EXISTS ${name}`)}))
print('CONSTRAINT_DROPPED')
`);
}

export function countFixtureComments(aperoId: number, marker: string): number {
    return backendJson(`
import json
from db.database import SessionLocal
from models.photo_comment import ProofPhotoComment
db = SessionLocal()
try:
    print(json.dumps(db.query(ProofPhotoComment).filter(
        ProofPhotoComment.apero_id == ${aperoId},
        ProofPhotoComment.content == ${pyString(marker)},
    ).count()))
finally:
    db.close()
`) as number;
}

export function countFixtureEvents(aperoId: number): number {
    return backendJson(`
import json
from db.database import SessionLocal
from models.realtime_event import RealtimeEvent
db = SessionLocal()
try:
    print(json.dumps(sum(
        1 for event in db.query(RealtimeEvent).all()
        if (event.payload or {}).get('beer_call_id') == ${aperoId}
    )))
finally:
    db.close()
`) as number;
}
