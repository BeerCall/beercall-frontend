import {execFileSync} from 'node:child_process';
import type {APIRequestContext} from '@playwright/test';
import {lastJsonLine, runPython} from './backendState';

export const RTDB_URL = process.env.FLUIDITE_RTDB_URL || 'http://127.0.0.1:9100';
export const FIREBASE_CONTAINER = process.env.FLUIDITE_FIREBASE_CONTAINER || 'beercall-fluidite-night-firebase-1';
export const RTDB_NAMESPACE = 'demo-beercall-local';

export interface ExcuseFixture {
    aperoId: number;
    ownerId: number;
    targetId: number;
    participantId: number;
    excuse: string;
    targetUsername: string;
}

export interface ReactionEventRow {
    id: string;
    dispatched_at: string | null;
    target_ref: string;
}

function dbJson<T>(script: string): T {
    return JSON.parse(lastJsonLine(runPython(script))) as T;
}

export function userId(username: string): number {
    return dbJson<{id: number}>(`
import json
from db.database import SessionLocal
from models.user import User
db = SessionLocal()
try:
    user = db.query(User).filter(User.username == ${JSON.stringify(username)}).one()
    print(json.dumps({'id': user.id}))
finally:
    db.close()
`).id;
}

export async function squadIdByInvite(
    request: APIRequestContext,
    accessToken: string,
    inviteCode: string,
): Promise<number> {
    const response = await request.get('/api/squads/', {
        headers: {Authorization: `Bearer ${accessToken}`},
    });
    if (!response.ok()) throw new Error(`Squads HTTP ${response.status}`);
    const squads = await response.json() as Array<{id: number; invite_code: string}>;
    const squad = squads.find((item) => item.invite_code === inviteCode);
    if (!squad) throw new Error(`Squad ${inviteCode} introuvable`);
    return squad.id;
}

export async function rtdbPut(path: string, value: unknown): Promise<void> {
    const response = await fetch(
        `${RTDB_URL}/${path}.json?ns=${RTDB_NAMESPACE}&access_token=owner`,
        {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(value), signal: AbortSignal.timeout(5000)},
    );
    if (!response.ok) throw new Error(`RTDB PUT ${response.status}`);
}

export async function rtdbGet<T>(path: string): Promise<T | null> {
    const response = await fetch(
        `${RTDB_URL}/${path}.json?ns=${RTDB_NAMESPACE}&access_token=owner`,
        {signal: AbortSignal.timeout(5000)},
    );
    if (!response.ok) throw new Error(`RTDB GET ${response.status}`);
    return await response.json() as T | null;
}

export async function rtdbDelete(path: string): Promise<void> {
    const response = await fetch(
        `${RTDB_URL}/${path}.json?ns=${RTDB_NAMESPACE}&access_token=owner`,
        {method: 'DELETE', signal: AbortSignal.timeout(5000)},
    );
    if (!response.ok) throw new Error(`RTDB DELETE ${response.status}`);
}

async function rtdbAlive(): Promise<boolean> {
    try {
        const response = await fetch(
            `${RTDB_URL}/.json?ns=${RTDB_NAMESPACE}&access_token=owner`,
            {signal: AbortSignal.timeout(1500)},
        );
        return response.ok;
    } catch {
        return false;
    }
}

export async function waitForRtdb(timeoutMs: number = 30_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (await rtdbAlive()) return;
        await new Promise((resolve) => setTimeout(resolve, 300));
    }
    throw new Error('Emulateur RTDB non pret');
}

export async function stopFirebase(): Promise<void> {
    execFileSync('docker', ['stop', FIREBASE_CONTAINER], {timeout: 30_000});
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
        if (!(await rtdbAlive())) return;
        await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error('Emulateur RTDB toujours joignable apres arret');
}

export async function startFirebase(): Promise<void> {
    execFileSync('docker', ['start', FIREBASE_CONTAINER], {timeout: 30_000});
    await waitForRtdb();
}

export function chatMessagePath(squadId: number, messageId: string): string {
    return `squads/${squadId}/messages/${messageId}`;
}

export interface ChatMessageSeed {
    authorId: number;
    authorUsername: string;
    text: string;
    reactions?: Record<string, string>;
}

export async function seedChatMessage(
    squadId: number,
    messageId: string,
    seed: ChatMessageSeed,
): Promise<void> {
    await rtdbPut(chatMessagePath(squadId, messageId), {
        text: seed.text,
        userId: seed.authorId,
        username: seed.authorUsername,
        timestamp: Date.now(),
        ...(seed.reactions ? {reactions: seed.reactions} : {}),
    });
}

export async function clearChatMessage(squadId: number, messageId: string): Promise<void> {
    await rtdbDelete(chatMessagePath(squadId, messageId));
}

export async function postChatNotify(
    request: APIRequestContext,
    accessToken: string,
    squadId: number,
    messageId: string,
    reaction: string,
) {
    return request.post(`/api/squads/${squadId}/messages/${messageId}/reaction-notify`, {
        headers: {Authorization: `Bearer ${accessToken}`},
        data: {reaction_id: reaction},
    });
}

export async function postExcuseReaction(
    request: APIRequestContext,
    accessToken: string,
    squadId: number,
    aperoId: number,
    targetId: number,
    reaction: string,
    operationId?: string,
) {
    return request.post(
        `/api/squads/${squadId}/beer-calls/bc_${aperoId}/worlds/piscine/${targetId}/reaction`,
        {
            headers: {Authorization: `Bearer ${accessToken}`},
            data: {
                reaction,
                ...(operationId ? {operation_id: operationId} : {}),
            },
        },
    );
}

export function createExcuseFixture(squadId: number, owner: string, target: string): ExcuseFixture {
    return dbJson<ExcuseFixture>(`
import json
from datetime import datetime, timezone
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant, AperoStatus, ParticipationStatus
from models.user import User
db = SessionLocal()
try:
    owner = db.query(User).filter(User.username == ${JSON.stringify(owner)}).one()
    target = db.query(User).filter(User.username == ${JSON.stringify(target)}).one()
    apero = Apero(
        squad_id=${squadId}, creator_id=owner.id, location_name='E2E reactions',
        latitude=48.8566, longitude=2.3522, photo_path=None,
        status=AperoStatus.ACTIVE, started_at=datetime.now(timezone.utc),
    )
    db.add(apero)
    db.flush()
    db.add(AperoParticipant(apero_id=apero.id, user_id=owner.id,
                            status=ParticipationStatus.JOINED, photo_path=None))
    participant = AperoParticipant(apero_id=apero.id, user_id=target.id,
                                   status=ParticipationStatus.DECLINED,
                                   excuse='E2E excuse reactions', photo_path=None)
    db.add(participant)
    db.commit()
    print(json.dumps({
        'aperoId': apero.id, 'ownerId': owner.id, 'targetId': target.id,
        'participantId': participant.id, 'excuse': participant.excuse,
        'targetUsername': target.username,
    }))
finally:
    db.close()
`);
}

export function ledgerCount(actorId: number, targetKind: string, targetRef: string): number {
    return dbJson<{count: number}>(`
import json
from db.database import SessionLocal
from models.reaction_ledger import ReactionNotificationLedger
db = SessionLocal()
try:
    count = db.query(ReactionNotificationLedger).filter(
        ReactionNotificationLedger.actor_id == ${actorId},
        ReactionNotificationLedger.target_kind == ${JSON.stringify(targetKind)},
        ReactionNotificationLedger.target_ref == ${JSON.stringify(targetRef)},
    ).count()
    print(json.dumps({'count': count}))
finally:
    db.close()
`).count;
}

export function operationCount(actorId: number): number {
    return dbJson<{count: number}>(`
import json
from db.database import SessionLocal
from models.reaction_ledger import ReactionOperation
db = SessionLocal()
try:
    count = db.query(ReactionOperation).filter(ReactionOperation.actor_id == ${actorId}).count()
    print(json.dumps({'count': count}))
finally:
    db.close()
`).count;
}

export function reactionEvents(targetKind: string, targetRef: string): ReactionEventRow[] {
    return dbJson<ReactionEventRow[]>(`
import json
from db.database import SessionLocal
from models.realtime_event import RealtimeEvent
db = SessionLocal()
try:
    rows = db.query(RealtimeEvent).order_by(RealtimeEvent.created_at).all()
    matched = []
    for row in rows:
        payload = row.payload if isinstance(row.payload, dict) else {}
        if payload.get('push_kind') != 'reaction_notify_v1':
            continue
        if payload.get('target_kind') != ${JSON.stringify(targetKind)}:
            continue
        if payload.get('target_ref') != ${JSON.stringify(targetRef)}:
            continue
        matched.append({
            'id': str(row.id),
            'dispatched_at': row.dispatched_at.isoformat() if row.dispatched_at else None,
            'target_ref': payload.get('target_ref'),
        })
    print(json.dumps(matched))
finally:
    db.close()
`);
}

export function seedLegacyExcuseReaction(participantId: number, reactorId: number): void {
    dbJson<{id: number}>(`
import json
from db.database import SessionLocal
from models.apero_excuse_reaction import AperoExcuseReaction
db = SessionLocal()
try:
    row = AperoExcuseReaction(participant_id=${participantId}, reactor_user_id=${reactorId}, reaction='cul_sec')
    db.add(row)
    db.commit()
    print(json.dumps({'id': row.id}))
finally:
    db.close()
`);
}

export function seedLegacyOnReferenceApero(squadId: number, excuse: string): {
    participantId: number;
    reactorId: number;
    excuse: string;
    username: string;
    created: boolean;
} {
    return dbJson<{participantId: number; reactorId: number; excuse: string; username: string; created: boolean}>(`
import json
from datetime import datetime, timezone
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant, AperoStatus, ParticipationStatus
from models.apero_excuse_reaction import AperoExcuseReaction
from models.user import User
db = SessionLocal()
try:
    apero = db.query(Apero).filter(Apero.squad_id == ${squadId}, Apero.status == AperoStatus.ACTIVE).order_by(Apero.created_at.desc()).first()
    if apero is None:
        apero = Apero(squad_id=${squadId}, creator_id=1, location_name='E2E legacy',
                      latitude=48.8566, longitude=2.3522, photo_path=None,
                      status=AperoStatus.ACTIVE, started_at=datetime.now(timezone.utc))
        db.add(apero)
        db.flush()
        db.add(AperoParticipant(apero_id=apero.id, user_id=1,
                                status=ParticipationStatus.JOINED, photo_path=None))
    participant = db.query(AperoParticipant).filter(
        AperoParticipant.apero_id == apero.id,
        AperoParticipant.status == ParticipationStatus.DECLINED,
        AperoParticipant.excuse == ${JSON.stringify(excuse)},
    ).order_by(AperoParticipant.id).first()
    if participant is None:
        participant = db.query(AperoParticipant).filter(
            AperoParticipant.apero_id == apero.id,
            AperoParticipant.status == ParticipationStatus.DECLINED,
            AperoParticipant.excuse.isnot(None),
            AperoParticipant.excuse != '',
        ).order_by(AperoParticipant.id).first()
    if participant is None:
        raise RuntimeError('Aucun participant DECLINED avec excuse pour la Piscine')
    reactor = db.query(User).filter(User.username == 'FluiditeDemo').one()
    existing = db.query(AperoExcuseReaction).filter(
        AperoExcuseReaction.participant_id == participant.id,
        AperoExcuseReaction.reactor_user_id == reactor.id,
    ).first()
    if existing is not None:
        # Données de référence partagées : ne jamais écraser une réaction existante.
        raise RuntimeError('Réaction déjà présente sur la référence : fixture non isolée')
    db.add(AperoExcuseReaction(participant_id=participant.id,
                               reactor_user_id=reactor.id, reaction='cul_sec'))
    db.commit()
    target = db.get(User, participant.user_id)
    print(json.dumps({'participantId': participant.id, 'reactorId': reactor.id,
                      'excuse': participant.excuse, 'username': target.username, 'created': True}))
finally:
    db.close()
`);
}

export function removeExcuseReaction(participantId: number, reactorId: number): void {
    runPython(`
from db.database import SessionLocal
from models.apero_excuse_reaction import AperoExcuseReaction
db = SessionLocal()
try:
    db.query(AperoExcuseReaction).filter(
        AperoExcuseReaction.participant_id == ${participantId},
        AperoExcuseReaction.reactor_user_id == ${reactorId},
    ).delete(synchronize_session=False)
    db.commit()
finally:
    db.close()
`);
}

export function cleanupReactions(options: {
    actorIds: number[];
    chatRefs: string[];
    excuseRefs: string[];
    aperoIds: number[];
}): void {
    dbJson<{ok: boolean}>(`
import json
from db.database import SessionLocal
from models.reaction_ledger import ReactionNotificationLedger, ReactionOperation
from models.realtime_event import RealtimeEvent
from models.apero import Apero, AperoParticipant
from models.apero_excuse_reaction import AperoExcuseReaction
db = SessionLocal()
try:
    refs = set(${JSON.stringify(options.chatRefs)} + ${JSON.stringify(options.excuseRefs)})
    for row in db.query(RealtimeEvent).all():
        payload = row.payload if isinstance(row.payload, dict) else {}
        if payload.get('target_ref') in refs:
            db.delete(row)
    actors = ${JSON.stringify(options.actorIds)}
    if actors:
        db.query(ReactionNotificationLedger).filter(ReactionNotificationLedger.actor_id.in_(actors)).delete(synchronize_session=False)
        db.query(ReactionOperation).filter(ReactionOperation.actor_id.in_(actors)).delete(synchronize_session=False)
    for apero_id in ${JSON.stringify(options.aperoIds)}:
        participant_ids = [row[0] for row in db.query(AperoParticipant.id).filter(AperoParticipant.apero_id == apero_id).all()]
        if participant_ids:
            db.query(AperoExcuseReaction).filter(AperoExcuseReaction.participant_id.in_(participant_ids)).delete(synchronize_session=False)
        db.query(AperoParticipant).filter(AperoParticipant.apero_id == apero_id).delete(synchronize_session=False)
        db.query(Apero).filter(Apero.id == apero_id).delete(synchronize_session=False)
    db.commit()
    print(json.dumps({'ok': True}))
finally:
    db.close()
`);
}

export function chatTargetRef(squadId: number, messageId: string): string {
    return `global:${squadId}:${messageId}`;
}

export function beerCallMessagePath(squadId: number, aperoId: number, messageId: string): string {
    return `squads/${squadId}/beer-calls/bc_${aperoId}/messages/${messageId}`;
}

export function beerCallTargetRef(squadId: number, aperoId: number, messageId: string): string {
    return `bc:${squadId}:${aperoId}:${messageId}`;
}

export async function seedBeerCallMessage(
    squadId: number,
    aperoId: number,
    messageId: string,
    seed: ChatMessageSeed,
): Promise<void> {
    await rtdbPut(beerCallMessagePath(squadId, aperoId, messageId), {
        text: seed.text,
        userId: seed.authorId,
        username: seed.authorUsername,
        timestamp: Date.now(),
        ...(seed.reactions ? {reactions: seed.reactions} : {}),
    });
}

export async function clearBeerCallMessage(squadId: number, aperoId: number, messageId: string): Promise<void> {
    await rtdbDelete(beerCallMessagePath(squadId, aperoId, messageId));
}

export async function postBeerCallChatNotify(
    request: APIRequestContext,
    accessToken: string,
    squadId: number,
    beerCallId: string,
    messageId: string,
    reaction: string,
) {
    return request.post(
        `/api/squads/${squadId}/beer-calls/${beerCallId}/messages/${messageId}/reaction-notify`,
        {headers: {Authorization: `Bearer ${accessToken}`}, data: {reaction_id: reaction}},
    );
}
