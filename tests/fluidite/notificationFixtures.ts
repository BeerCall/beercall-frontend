import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {APIRequestContext, Browser, BrowserContext, Page} from '@playwright/test';
import {BACKEND_CONTAINER} from './backendState';
import {loginAs} from './contextTracker';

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
    tag?: string;
    renotify?: boolean;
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

export interface InvitationAperoOptions {
    label: string;
    owner: string;
    participants?: Array<{username: string; status: 'joined' | 'declined' | 'ghost'}>;
    startedOffsetSeconds?: number | null;
    createdOffsetSeconds?: number;
    scheduledOffsetSeconds?: number | null;
    status?: 'active' | 'scheduled' | 'ended' | 'cancelled';
    latitude?: number;
    longitude?: number;
}

export interface InvitationRow {
    id: string;
    recipient_id: number;
    sender_id: number | null;
    window_index: number;
    event_id: string | null;
    created_at: string;
}

export function createInvitationUsers(usernames: string[]): Array<{id: number; username: string}> {
    if (usernames.length === 0) return [];
    return backendJson(`
import json
from db.database import SessionLocal
from models.user import User
from passlib.context import CryptContext
names = json.loads(${pyJson(usernames)})
hashed = CryptContext(schemes=['bcrypt'], deprecated='auto').hash(${pyString(TEST_PASSWORD)})
db = SessionLocal()
try:
    created = []
    for name in names:
        user = db.query(User).filter_by(username=name).first()
        if user is None:
            user = User(username=name, hashed_password=hashed)
            db.add(user)
            db.flush()
        else:
            user.hashed_password = hashed
        created.append({'id': user.id, 'username': user.username})
    db.commit()
    print(json.dumps(created))
finally:
    db.close()
`) as Array<{id: number; username: string}>;
}

export function setupInvitationApero(options: InvitationAperoOptions): {aperoId: number; ownerId: number} {
    const participants = options.participants ?? [];
    const startedOffset = options.startedOffsetSeconds === undefined
        ? '0'
        : options.startedOffsetSeconds === null ? 'None' : String(options.startedOffsetSeconds);
    const createdOffset = options.createdOffsetSeconds ?? 0;
    const scheduledOffset = options.scheduledOffsetSeconds === undefined || options.scheduledOffsetSeconds === null
        ? 'None'
        : String(options.scheduledOffsetSeconds);
    return backendJson(`
import json
from datetime import datetime, timezone, timedelta
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant, AperoStatus, ParticipationStatus
from models.user import User
owner_name = ${pyString(options.owner)}
label = ${pyString(options.label)}
participants = json.loads(${pyJson(participants)})
started_offset = ${startedOffset}
created_offset = ${createdOffset}
scheduled_offset = ${scheduledOffset}
status_name = ${pyString(options.status ?? 'active')}
db = SessionLocal()
try:
    owner = db.query(User).filter_by(username=owner_name).one()
    now = datetime.now(timezone.utc)
    started = None if started_offset is None else now - timedelta(seconds=started_offset)
    scheduled = None if scheduled_offset is None else now + timedelta(seconds=scheduled_offset)
    status = {'active': AperoStatus.ACTIVE, 'scheduled': AperoStatus.SCHEDULED,
              'ended': AperoStatus.ENDED, 'cancelled': AperoStatus.CANCELLED}[status_name]
    apero = Apero(
        squad_id=${SQUAD_ID}, creator_id=owner.id, location_name=label,
        latitude=${options.latitude ?? 48.8566}, longitude=${options.longitude ?? 2.3522}, status=status,
        scheduled_for=scheduled, started_at=started,
        ended_at=(started + timedelta(hours=4)) if started is not None else None,
        created_at=now - timedelta(seconds=created_offset),
    )
    db.add(apero)
    db.flush()
    rows = [{'username': owner_name, 'status': 'joined'}] + participants
    seen = set()
    for row in rows:
        if row['username'] in seen:
            continue
        seen.add(row['username'])
        user = db.query(User).filter_by(username=row['username']).one()
        mapped = {'joined': ParticipationStatus.JOINED,
                  'declined': ParticipationStatus.DECLINED,
                  'ghost': ParticipationStatus.GHOST}[row['status']]
        db.add(AperoParticipant(apero_id=apero.id, user_id=user.id, status=mapped, created_at=now))
    db.commit()
    print(json.dumps({'aperoId': apero.id, 'ownerId': owner.id}))
except Exception:
    db.rollback()
    raise
finally:
    db.close()
`) as {aperoId: number; ownerId: number};
}

export function updateInvitationApero(aperoId: number, options: {
    startedOffsetSeconds?: number | null;
    scheduledOffsetSeconds?: number | null;
    status?: 'active' | 'scheduled' | 'ended' | 'cancelled';
}): void {
    const assignments: string[] = [];
    if (options.startedOffsetSeconds !== undefined) {
        assignments.push(options.startedOffsetSeconds === null
            ? "fields['started_at'] = None"
            : `fields['started_at'] = now - timedelta(seconds=${options.startedOffsetSeconds})`);
        assignments.push(options.startedOffsetSeconds === null
            ? "fields['ended_at'] = None"
            : `fields['ended_at'] = now - timedelta(seconds=${options.startedOffsetSeconds}) + timedelta(hours=4)`);
    }
    if (options.scheduledOffsetSeconds !== undefined) {
        assignments.push(options.scheduledOffsetSeconds === null
            ? "fields['scheduled_for'] = None"
            : `fields['scheduled_for'] = now + timedelta(seconds=${options.scheduledOffsetSeconds})`);
    }
    if (options.status !== undefined) {
        assignments.push(`fields['status'] = {'active': AperoStatus.ACTIVE, 'scheduled': AperoStatus.SCHEDULED, `
            + `'ended': AperoStatus.ENDED, 'cancelled': AperoStatus.CANCELLED}[${pyString(options.status)}]`);
    }
    boundedPython(`
from datetime import datetime, timezone, timedelta
from db.database import SessionLocal
from models.apero import Apero, AperoStatus
now = datetime.now(timezone.utc)
fields = {}
${assignments.join('\n')}
if fields:
    db = SessionLocal()
    try:
        db.query(Apero).filter(Apero.id == ${aperoId}).update(fields, synchronize_session=False)
        db.commit()
    finally:
        db.close()
`);
}

export function addInvitationParticipant(aperoId: number, username: string,
    status: 'joined' | 'declined' | 'ghost' = 'joined'): void {
    boundedPython(`
from datetime import datetime, timezone
from db.database import SessionLocal
from models.apero import AperoParticipant, ParticipationStatus
from models.user import User
db = SessionLocal()
try:
    user = db.query(User).filter_by(username=${pyString(username)}).one()
    existing = db.query(AperoParticipant).filter_by(apero_id=${aperoId}, user_id=user.id).first()
    mapped = {'joined': ParticipationStatus.JOINED, 'declined': ParticipationStatus.DECLINED,
              'ghost': ParticipationStatus.GHOST}[${pyString(status)}]
    if existing is None:
        db.add(AperoParticipant(apero_id=${aperoId}, user_id=user.id, status=mapped,
                                created_at=datetime.now(timezone.utc)))
    else:
        existing.status = mapped
    db.commit()
finally:
    db.close()
`);
}

export function invitationRows(aperoId: number): InvitationRow[] {
    return backendJson(`
import json
from db.database import SessionLocal
from models.apero_invitation import AperoInvitation
db = SessionLocal()
try:
    rows = db.query(AperoInvitation).filter(AperoInvitation.apero_id == ${aperoId}).order_by(AperoInvitation.created_at).all()
    print(json.dumps([{
        'id': str(row.id), 'recipient_id': row.recipient_id, 'sender_id': row.sender_id,
        'window_index': int(row.window_index), 'event_id': str(row.event_id) if row.event_id else None,
        'created_at': row.created_at.isoformat() if row.created_at else None,
    } for row in rows]))
finally:
    db.close()
`) as InvitationRow[];
}

export function invitationEventIds(aperoId: number): string[] {
    return backendJson(`
import json
from db.database import SessionLocal
from models.realtime_event import RealtimeEvent
db = SessionLocal()
try:
    ids = []
    for event in db.query(RealtimeEvent).all():
        payload = event.payload or {}
        if payload.get('beer_call_id') == ${aperoId} and payload.get('push_kind') == 'apero_invitation_v1':
            ids.append(str(event.id))
    print(json.dumps(ids))
finally:
    db.close()
`) as string[];
}

export function invitationAccess(aperoId: number, username: string): {squadMember: boolean; participant: string | null} {
    return backendJson(`
import json
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant
from models.user import User
from models.squad import Squad
db = SessionLocal()
try:
    user = db.query(User).filter_by(username=${pyString(username)}).one()
    apero = db.get(Apero, ${aperoId})
    squad = db.get(Squad, apero.squad_id)
    participant = db.query(AperoParticipant).filter_by(apero_id=apero.id, user_id=user.id).first()
    print(json.dumps({
        'squadMember': any(member.id == user.id for member in squad.members),
        'participant': participant.status.value if participant else None,
    }))
finally:
    db.close()
`) as {squadMember: boolean; participant: string | null};
}

export function cleanupInvitationFixtures(aperoIds: number[], usernames: string[]): void {
    boundedPython(`
import json
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant
from models.apero_invitation import AperoInvitation
from models.realtime_event import RealtimeEvent
from models.user import User
apero_ids = json.loads(${pyJson(aperoIds)})
names = json.loads(${pyJson(usernames)})
db = SessionLocal()
try:
    if apero_ids:
        db.query(AperoInvitation).filter(AperoInvitation.apero_id.in_(apero_ids)).delete(synchronize_session=False)
        for event in db.query(RealtimeEvent).all():
            payload = event.payload or {}
            if payload.get('beer_call_id') in apero_ids:
                db.delete(event)
        db.query(AperoParticipant).filter(AperoParticipant.apero_id.in_(apero_ids)).delete(synchronize_session=False)
        db.query(Apero).filter(Apero.id.in_(apero_ids)).delete(synchronize_session=False)
    if names:
        db.query(User).filter(User.username.in_(names)).delete(synchronize_session=False)
    db.commit()
finally:
    db.close()
`);
}

export interface InvitationUserState {
    id: number;
    username: string;
    push_token: string | null;
    capsules: number | null;
    consecutive_joins: number | null;
    consecutive_declines: number | null;
    consecutive_piscine: number | null;
    ia_fraud_count: number | null;
    last_latitude: number | null;
    last_longitude: number | null;
    last_location_at: string | null;
    badges: number[];
    skins: number[];
}

export function snapshotInvitationUsers(usernames: string[]): InvitationUserState[] {
    return backendJson(`
import json
from db.database import SessionLocal
from models.user import User
names = json.loads(${pyJson(usernames)})
db = SessionLocal()
try:
    rows = db.query(User).filter(User.username.in_(names)).order_by(User.id).all()
    print(json.dumps([{
        'id': user.id, 'username': user.username, 'push_token': user.push_token,
        'capsules': user.capsules, 'consecutive_joins': user.consecutive_joins,
        'consecutive_declines': user.consecutive_declines,
        'consecutive_piscine': user.consecutive_piscine,
        'ia_fraud_count': user.ia_fraud_count,
        'last_latitude': user.last_latitude, 'last_longitude': user.last_longitude,
        'last_location_at': user.last_location_at.isoformat() if user.last_location_at else None,
        'badges': sorted(badge.id for badge in user.badges),
        'skins': sorted(skin.id for skin in user.skins),
    } for user in rows]))
finally:
    db.close()
`) as InvitationUserState[];
}

export function restoreInvitationUsers(states: InvitationUserState[]): void {
    if (states.length === 0) return;
    boundedPython(`
import json
from datetime import datetime
from db.database import SessionLocal
from models.gamification import Badge, Skin
from models.user import User
states = json.loads(${pyJson(states)})
db = SessionLocal()
try:
    for state in states:
        user = db.get(User, state['id'])
        if user is None or user.username != state['username']:
            continue
        user.push_token = state['push_token']
        user.capsules = state['capsules']
        user.consecutive_joins = state['consecutive_joins']
        user.consecutive_declines = state['consecutive_declines']
        user.consecutive_piscine = state['consecutive_piscine']
        user.ia_fraud_count = state['ia_fraud_count']
        user.last_latitude = state['last_latitude']
        user.last_longitude = state['last_longitude']
        user.last_location_at = (datetime.fromisoformat(state['last_location_at'])
                                 if state['last_location_at'] else None)
        user.badges = db.query(Badge).filter(Badge.id.in_(state['badges'])).all() if state['badges'] else []
        user.skins = db.query(Skin).filter(Skin.id.in_(state['skins'])).all() if state['skins'] else []
    db.commit()
finally:
    db.close()
`);
}

export function invitationUploadPaths(aperoIds: number[]): string[] {
    if (aperoIds.length === 0) return [];
    return backendJson(`
import json
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant
ids = json.loads(${pyJson(aperoIds)})
db = SessionLocal()
try:
    paths = set()
    for apero in db.query(Apero).filter(Apero.id.in_(ids)).all():
        if apero.photo_path:
            paths.add(apero.photo_path)
    for participant in db.query(AperoParticipant).filter(AperoParticipant.apero_id.in_(ids)).all():
        if participant.photo_path:
            paths.add(participant.photo_path)
    print(json.dumps(sorted(paths)))
finally:
    db.close()
`) as string[];
}

export function removeInvitationUploads(paths: string[]): void {
    if (paths.length === 0) return;
    boundedPython(`
import json, os
paths = json.loads(${pyJson(paths)})
for relative in paths:
    if not isinstance(relative, str) or not relative.startswith('uploads/') or '..' in relative:
        continue
    try:
        os.remove('/app/' + relative)
    except FileNotFoundError:
        pass
`);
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
