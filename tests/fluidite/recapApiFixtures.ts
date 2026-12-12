import { lastJsonLine, runPython } from './backendState';

/**
 * Fixtures du récap annuel (lot R1).
 *
 * Toutes les dates sont antidatées explicitement (created_at, started_at,
 * ended_at, participations, user_skins, users, captures) et calculées sur
 * l'année N−1 de l'exécution : aucun littéral d'année.
 */
export const RECAP_PASSWORD = 'RecapE2e2026!';

export const RECAP_USERS = {
    alpha: 'RcapAlpha',
    bravo: 'RcapBravo',
    charlie: 'RcapCharlie',
    delta: 'RcapDelta',
    outsider: 'RcapOutsider',
    single: 'RcapSingle',
} as const;

export interface RecapFixture {
    year: number;
    squadA: number;
    squadB: number;
    squadC: number;
    squadD: number;
    users: {
        alpha: number;
        bravo: number;
        charlie: number;
        delta: number;
        outsider: number;
        single: number;
    };
    barAId: string;
    barBId: string;
    barAThumb: string;
    barBThumb: string;
    firstStarted: string;
    lastStarted: string;
    streakFrom: string;
    streakTo: string;
    unansweredFrom: string;
    unansweredTo: string;
    hibernationFrom: string;
    hibernationTo: string;
    singleStarted: string;
    b2CapturedAt: string;
    openAperoId: number;
    alphaJoinedDates: string[];
    alphaJoinedHours: number[];
}

const PURGE_SCRIPT = `
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant
from models.bardex import Bar, UserBarCapture
from models.gamification import Skin, user_skins
from models.squad import Squad, squad_members
from models.user import User

PREFIX = 'Rcap'
db = SessionLocal()
try:
    users = db.query(User).filter(User.username.like(PREFIX + '%')).all()
    uids = [user.id for user in users]
    squads = db.query(Squad).filter(Squad.name.like(PREFIX + '%')).all()
    sids = [squad.id for squad in squads]
    bars = db.query(Bar).filter(Bar.id.like('e2e-recap-%')).all()
    bids = [bar.id for bar in bars]
    skins = db.query(Skin).filter(Skin.id.like('E2E_RECAP_%')).all()
    skids = [skin.id for skin in skins]
    apero_ids = set()
    if sids:
        apero_ids.update(row[0] for row in db.query(Apero.id).filter(Apero.squad_id.in_(sids)).all())
    if bids:
        apero_ids.update(row[0] for row in db.query(Apero.id).filter(Apero.bar_id.in_(bids)).all())
    if uids:
        apero_ids.update(row[0] for row in db.query(Apero.id).filter(Apero.creator_id.in_(uids)).all())
    if apero_ids:
        db.query(AperoParticipant).filter(
            AperoParticipant.apero_id.in_(list(apero_ids))
        ).delete(synchronize_session=False)
    if uids:
        db.query(AperoParticipant).filter(
            AperoParticipant.user_id.in_(uids)
        ).delete(synchronize_session=False)
    if apero_ids:
        db.query(Apero).filter(Apero.id.in_(list(apero_ids))).delete(synchronize_session=False)
    if uids:
        db.execute(user_skins.delete().where(user_skins.c.user_id.in_(uids)))
        db.execute(UserBarCapture.__table__.delete().where(UserBarCapture.user_id.in_(uids)))
        db.execute(squad_members.delete().where(squad_members.c.user_id.in_(uids)))
    if sids:
        db.execute(squad_members.delete().where(squad_members.c.squad_id.in_(sids)))
        db.query(Squad).filter(Squad.id.in_(sids)).delete(synchronize_session=False)
    if bids:
        db.query(UserBarCapture).filter(UserBarCapture.bar_id.in_(bids)).delete(synchronize_session=False)
        db.query(Bar).filter(Bar.id.in_(bids)).delete(synchronize_session=False)
    if uids:
        db.query(User).filter(User.id.in_(uids)).delete(synchronize_session=False)
    if skids:
        db.query(Skin).filter(Skin.id.in_(skids)).delete(synchronize_session=False)
    db.commit()
    print('PURGED')
finally:
    db.close()
`;

function buildCreateScript(year: number): string {
    return `
import json
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from core.security import get_password_hash
from db.database import SessionLocal
from models.apero import Apero, AperoParticipant, AperoStatus, ParticipationStatus
from models.bardex import Bar, UserBarCapture
from models.gamification import Skin, user_skins
from models.squad import Squad, squad_members
from models.user import User

YEAR = ${year}
PASSWORD = 'RecapE2e2026!'
PARIS = ZoneInfo('Europe/Paris')
HOUR = timedelta(hours=1)
MINUTE = timedelta(minutes=1)


def at(year, month, day, hour, minute=0):
    return datetime(year, month, day, hour, minute, tzinfo=PARIS)


def shift(base, **kwargs):
    return base + timedelta(**kwargs)


def paris_iso(value):
    return value.astimezone(PARIS).isoformat()


def create_user(db, username, created_at):
    user = User(
        username=username,
        hashed_password=get_password_hash(PASSWORD),
        created_at=created_at,
        capsules=0,
        avatar_render_status='missing',
    )
    db.add(user)
    db.flush()
    return user


def create_squad(db, name, icon, color, members, invite_code):
    squad = Squad(name=name, icon=icon, color=color, invite_code=invite_code)
    db.add(squad)
    db.flush()
    for member in members:
        db.execute(squad_members.insert().values(user_id=member.id, squad_id=squad.id))
    return squad


def create_bar(db, bar_id, name, city, icon, rarity, rarity_label, thumb):
    bar = Bar(
        id=bar_id,
        city=city,
        dex_num=bar_id[-2:],
        name=name,
        type='bar',
        icon=icon,
        rarity=rarity,
        rarity_label=rarity_label,
        gradient='#111111,#222222',
        reward_pills=1,
        latitude=50.63,
        longitude=3.06,
        active=True,
        thumb_path=thumb,
    )
    db.add(bar)
    db.flush()
    return bar


def create_skin(db, skin_id, price):
    db.add(Skin(
        id=skin_id,
        name=skin_id,
        gender='unisex',
        category='head',
        price_caps=price,
        available=True,
    ))


def create_apero(db, squad, creator, created_at, started_at, status, location_name,
                 photo_path=None, bar_id=None, ended_at=None):
    if ended_at is None and started_at is not None and status in (
        AperoStatus.ENDED, AperoStatus.CANCELLED
    ):
        ended_at = started_at + timedelta(hours=4)
    apero = Apero(
        squad_id=squad.id,
        creator_id=creator.id,
        location_name=location_name,
        latitude=48.8566,
        longitude=2.3522,
        photo_path=photo_path,
        created_at=created_at,
        status=status,
        started_at=started_at,
        ended_at=ended_at,
        bar_id=bar_id,
    )
    db.add(apero)
    db.flush()
    return apero


def participant(db, apero, user, state, created_at, photo_path=None):
    db.add(AperoParticipant(
        apero_id=apero.id,
        user_id=user.id,
        status=ParticipationStatus[state],
        created_at=created_at,
        photo_path=photo_path,
    ))


db = SessionLocal()
try:
    # Repart d'un état propre même si le spec est rejoué sur la même pile.
    users = db.query(User).filter(User.username.like('Rcap%')).all()
    uids = [user.id for user in users]
    squads = db.query(Squad).filter(Squad.name.like('Rcap%')).all()
    sids = [squad.id for squad in squads]
    bars = db.query(Bar).filter(Bar.id.like('e2e-recap-%')).all()
    bids = [bar.id for bar in bars]
    skins = db.query(Skin).filter(Skin.id.like('E2E_RECAP_%')).all()
    skids = [skin.id for skin in skins]
    apero_ids = set()
    if sids:
        apero_ids.update(row[0] for row in db.query(Apero.id).filter(Apero.squad_id.in_(sids)).all())
    if bids:
        apero_ids.update(row[0] for row in db.query(Apero.id).filter(Apero.bar_id.in_(bids)).all())
    if uids:
        apero_ids.update(row[0] for row in db.query(Apero.id).filter(Apero.creator_id.in_(uids)).all())
    if apero_ids:
        db.query(AperoParticipant).filter(
            AperoParticipant.apero_id.in_(list(apero_ids))
        ).delete(synchronize_session=False)
    if uids:
        db.query(AperoParticipant).filter(
            AperoParticipant.user_id.in_(uids)
        ).delete(synchronize_session=False)
    if apero_ids:
        db.query(Apero).filter(Apero.id.in_(list(apero_ids))).delete(synchronize_session=False)
    if uids:
        db.execute(user_skins.delete().where(user_skins.c.user_id.in_(uids)))
        db.execute(UserBarCapture.__table__.delete().where(UserBarCapture.user_id.in_(uids)))
        db.execute(squad_members.delete().where(squad_members.c.user_id.in_(uids)))
    if sids:
        db.execute(squad_members.delete().where(squad_members.c.squad_id.in_(sids)))
        db.query(Squad).filter(Squad.id.in_(sids)).delete(synchronize_session=False)
    if bids:
        db.query(UserBarCapture).filter(UserBarCapture.bar_id.in_(bids)).delete(synchronize_session=False)
        db.query(Bar).filter(Bar.id.in_(bids)).delete(synchronize_session=False)
    if uids:
        db.query(User).filter(User.id.in_(uids)).delete(synchronize_session=False)
    if skids:
        db.query(Skin).filter(Skin.id.in_(skids)).delete(synchronize_session=False)
    db.commit()

    created_at = at(YEAR, 1, 1, 8, 0)
    alpha = create_user(db, 'RcapAlpha', created_at)
    bravo = create_user(db, 'RcapBravo', created_at)
    charlie = create_user(db, 'RcapCharlie', created_at)
    delta = create_user(db, 'RcapDelta', created_at)
    outsider = create_user(db, 'RcapOutsider', created_at)
    single = create_user(db, 'RcapSingle', created_at)

    squad_a = create_squad(db, 'Rcap Squad A', 'beer', '#FFCC00',
                           [alpha, bravo, charlie, delta], 'rcap-squad-a')
    squad_b = create_squad(db, 'Rcap Squad B', 'pizza', '#06B6D4',
                           [alpha, bravo], 'rcap-squad-b')
    squad_c = create_squad(db, 'Rcap Solo', 'wine', '#22C55E',
                           [alpha], 'rcap-solo')
    squad_d = create_squad(db, 'Rcap Single Squad', 'beer', '#F97316',
                           [single], 'rcap-single')

    bar_a = create_bar(db, 'e2e-recap-comptoir', 'Le Comptoir E2E', 'Lille', '🍺',
                       'rare', 'Rare', '/uploads/bardex/e2e-comptoir.webp')
    bar_b = create_bar(db, 'e2e-recap-cave', 'La Cave E2E', 'Roubaix', '🍷',
                       'epic', 'Épique', '/uploads/bardex/e2e-cave.webp')
    bar_c = create_bar(db, 'e2e-recap-cache', 'Bar Caché E2E', 'Lille', '🍸',
                       'common', 'Commune', '/uploads/bardex/e2e-cache.webp')

    create_skin(db, 'E2E_RECAP_INIT', 999)
    create_skin(db, 'E2E_RECAP_A', 500)
    create_skin(db, 'E2E_RECAP_B', 250)
    create_skin(db, 'E2E_RECAP_750', 750)
    create_skin(db, 'E2E_RECAP_ZERO', 0)
    db.flush()

    def unlock(user, skin_id, at_value):
        db.execute(user_skins.insert().values(
            user_id=user.id, skin_id=skin_id, unlocked_at=at_value,
        ))

    unlock(alpha, 'E2E_RECAP_INIT', shift(created_at, seconds=60))
    unlock(alpha, 'E2E_RECAP_A', at(YEAR, 3, 15, 12, 0))
    unlock(alpha, 'E2E_RECAP_B', at(YEAR, 6, 20, 12, 0))
    unlock(bravo, 'E2E_RECAP_INIT', shift(created_at, seconds=60))
    unlock(bravo, 'E2E_RECAP_750', at(YEAR, 5, 1, 12, 0))
    unlock(delta, 'E2E_RECAP_ZERO', at(YEAR, 4, 1, 12, 0))

    # Apéro de l'année précédente : exclu de l'année, visible dans available_years.
    previous = create_apero(db, squad_a, alpha, at(YEAR - 1, 1, 1, 8, 0),
                            at(YEAR - 1, 1, 5, 20, 0), AperoStatus.ENDED, 'Vieux Bar')
    participant(db, previous, alpha, 'JOINED', shift(previous.started_at, seconds=60))
    participant(db, previous, bravo, 'JOINED', shift(previous.started_at, seconds=30))

    # A1 : initiateur Alpha, bar A.
    a1 = create_apero(db, squad_a, alpha, at(YEAR, 1, 1, 8, 5), at(YEAR, 1, 9, 19, 30),
                      AperoStatus.ENDED, 'Le Comptoir', 'uploads/aperos/rcap-a1.jpg',
                      bar_a.id)
    participant(db, a1, alpha, 'JOINED', shift(a1.started_at, seconds=600),
                'uploads/aperos/rcap-a1.jpg')
    participant(db, a1, bravo, 'JOINED', shift(a1.started_at, seconds=120))
    participant(db, a1, charlie, 'JOINED', shift(a1.started_at, seconds=300))
    participant(db, a1, delta, 'DECLINED', shift(a1.started_at, seconds=50))

    # A2 : Alpha réagit en 60 s, bar A.
    a2 = create_apero(db, squad_a, bravo, at(YEAR, 2, 1, 8, 0), at(YEAR, 2, 6, 20, 0),
                      AperoStatus.ENDED, 'Le Comptoir', 'uploads/aperos/rcap-a2.jpg',
                      bar_a.id)
    participant(db, a2, alpha, 'JOINED', shift(a2.started_at, seconds=60))
    participant(db, a2, bravo, 'JOINED', shift(a2.started_at, seconds=10),
                'uploads/aperos/rcap-a2.jpg')
    participant(db, a2, charlie, 'JOINED', shift(a2.started_at, seconds=200))
    participant(db, a2, delta, 'JOINED', shift(a2.started_at, seconds=90))

    # A12 : même jour que A2 en soirée (nuit, jour de pointe).
    a12 = create_apero(db, squad_a, delta, at(YEAR, 2, 3, 8, 0), at(YEAR, 2, 6, 22, 0),
                       AperoStatus.ENDED, 'Afterwork')
    participant(db, a12, alpha, 'JOINED', shift(a12.started_at, seconds=60))
    participant(db, a12, bravo, 'JOINED', shift(a12.started_at, seconds=90))
    participant(db, a12, charlie, 'JOINED', shift(a12.started_at, seconds=40))
    participant(db, a12, delta, 'JOINED', shift(a12.started_at, seconds=5))

    # A3 : Alpha réagit avant le lancement (max(0) → 0 s).
    a3 = create_apero(db, squad_a, bravo, at(YEAR, 3, 1, 8, 0), at(YEAR, 3, 12, 19, 0),
                      AperoStatus.ENDED, 'Chez Paulette', 'uploads/aperos/rcap-a3.jpg')
    participant(db, a3, alpha, 'JOINED', shift(a3.started_at, seconds=-30))
    participant(db, a3, bravo, 'JOINED', shift(a3.started_at, seconds=5),
                'uploads/aperos/rcap-a3.jpg')
    participant(db, a3, charlie, 'DECLINED', shift(a3.started_at, seconds=20))

    # A4 / A5 : Alpha en dodo (aucune ligne), deux apéros clos consécutifs.
    a4 = create_apero(db, squad_a, charlie, at(YEAR, 4, 1, 8, 0), at(YEAR, 4, 2, 19, 30),
                      AperoStatus.ENDED, 'La Cave', 'uploads/aperos/rcap-a4.jpg',
                      bar_b.id)
    participant(db, a4, bravo, 'JOINED', shift(a4.started_at, seconds=100))
    participant(db, a4, charlie, 'JOINED', shift(a4.started_at, seconds=5),
                'uploads/aperos/rcap-a4.jpg')
    participant(db, a4, delta, 'DECLINED', shift(a4.started_at, seconds=30))

    a5 = create_apero(db, squad_a, delta, at(YEAR, 5, 1, 8, 0), at(YEAR, 5, 7, 21, 0),
                      AperoStatus.ENDED, 'La Cave', 'uploads/aperos/rcap-a5.jpg',
                      bar_b.id)
    participant(db, a5, bravo, 'DECLINED', shift(a5.started_at, seconds=10))
    participant(db, a5, charlie, 'JOINED', shift(a5.started_at, seconds=20))
    participant(db, a5, delta, 'JOINED', shift(a5.started_at, seconds=5),
                'uploads/aperos/rcap-a5.jpg')

    # A6 : initiateur Alpha ; première série de présence.
    a6 = create_apero(db, squad_a, alpha, at(YEAR, 6, 1, 8, 0), at(YEAR, 6, 4, 20, 0),
                      AperoStatus.ENDED, 'Le Comptoir', 'uploads/aperos/rcap-a6.jpg',
                      bar_a.id)
    participant(db, a6, alpha, 'JOINED', shift(a6.started_at, seconds=300),
                'uploads/aperos/rcap-a6.jpg')
    participant(db, a6, bravo, 'JOINED', shift(a6.started_at, seconds=120))
    participant(db, a6, charlie, 'JOINED', shift(a6.started_at, seconds=300))
    participant(db, a6, delta, 'JOINED', shift(a6.started_at, seconds=600))

    a7 = create_apero(db, squad_a, bravo, at(YEAR, 7, 1, 8, 0), at(YEAR, 7, 14, 20, 0),
                      AperoStatus.ENDED, 'Afterwork', 'uploads/aperos/rcap-a7.jpg')
    participant(db, a7, alpha, 'JOINED', shift(a7.started_at, seconds=600))
    participant(db, a7, bravo, 'JOINED', shift(a7.started_at, seconds=10),
                'uploads/aperos/rcap-a7.jpg')
    participant(db, a7, charlie, 'JOINED', shift(a7.started_at, seconds=60))
    participant(db, a7, delta, 'JOINED', shift(a7.started_at, seconds=120))

    # A8 : initiateur Alpha, nuit (23 h), plus longue hibernation jusqu'à A9.
    a8 = create_apero(db, squad_a, alpha, at(YEAR, 8, 1, 8, 0), at(YEAR, 8, 27, 23, 0),
                      AperoStatus.ENDED, 'Le Comptoir', 'uploads/aperos/rcap-a8.jpg',
                      bar_a.id)
    participant(db, a8, alpha, 'JOINED', shift(a8.started_at, seconds=200),
                'uploads/aperos/rcap-a8.jpg')
    participant(db, a8, bravo, 'JOINED', shift(a8.started_at, seconds=30))
    participant(db, a8, charlie, 'JOINED', shift(a8.started_at, seconds=45))

    # Semaine rush : lundi local → 31/12 tronqué, 3 apéros rejoints.
    a9 = create_apero(db, squad_a, charlie, at(YEAR, 12, 1, 8, 0), at(YEAR, 12, 29, 20, 0),
                      AperoStatus.ENDED, 'Le Comptoir', 'uploads/aperos/rcap-a9.jpg',
                      bar_a.id)
    participant(db, a9, alpha, 'JOINED', shift(a9.started_at, seconds=120))
    participant(db, a9, bravo, 'JOINED', shift(a9.started_at, seconds=60))
    participant(db, a9, charlie, 'JOINED', shift(a9.started_at, seconds=5),
                'uploads/aperos/rcap-a9.jpg')
    participant(db, a9, delta, 'JOINED', shift(a9.started_at, seconds=80))

    a10 = create_apero(db, squad_a, alpha, at(YEAR, 12, 2, 8, 0), at(YEAR, 12, 30, 20, 0),
                       AperoStatus.ENDED, 'Le Comptoir', 'uploads/aperos/rcap-a10.jpg',
                       bar_a.id)
    participant(db, a10, alpha, 'JOINED', shift(a10.started_at, seconds=100),
                'uploads/aperos/rcap-a10.jpg')
    participant(db, a10, bravo, 'JOINED', shift(a10.started_at, seconds=40))
    participant(db, a10, charlie, 'JOINED', shift(a10.started_at, seconds=50))
    participant(db, a10, delta, 'DECLINED', shift(a10.started_at, seconds=10))

    a11 = create_apero(db, squad_a, bravo, at(YEAR, 12, 3, 8, 0), at(YEAR, 12, 31, 19, 0),
                       AperoStatus.ENDED, 'La Cave', 'uploads/aperos/rcap-a11.jpg',
                       bar_b.id)
    participant(db, a11, alpha, 'JOINED', shift(a11.started_at, seconds=300))
    participant(db, a11, bravo, 'JOINED', shift(a11.started_at, seconds=5),
                'uploads/aperos/rcap-a11.jpg')
    participant(db, a11, charlie, 'JOINED', shift(a11.started_at, seconds=35))
    participant(db, a11, delta, 'JOINED', shift(a11.started_at, seconds=90))

    # A14 : programmé par Alpha puis démarré par Bravo, sans participation d'Alpha.
    # hosted_count doit compter les apéros créés par Alpha même non rejoints.
    a14 = create_apero(db, squad_a, alpha, at(YEAR, 12, 20, 9, 0), at(YEAR, 12, 31, 21, 0),
                       AperoStatus.ENDED, 'Programmé', 'uploads/aperos/rcap-a14.jpg')
    participant(db, a14, bravo, 'JOINED', shift(a14.started_at, seconds=5),
                'uploads/aperos/rcap-a14.jpg')

    # Statuts jamais comptés (SCHEDULED sans started_at, CANCELLED).
    scheduled = create_apero(db, squad_a, bravo, at(YEAR, 9, 1, 8, 0), None,
                             AperoStatus.SCHEDULED, 'Planifié')
    participant(db, scheduled, alpha, 'JOINED', at(YEAR, 9, 1, 8, 5))
    cancelled = create_apero(db, squad_a, bravo, at(YEAR, 10, 1, 8, 0),
                             at(YEAR, 10, 2, 20, 0), AperoStatus.CANCELLED, 'Annulé')
    participant(db, cancelled, alpha, 'JOINED', at(YEAR, 10, 1, 8, 5))

    # Squad B : Alpha rejoint un apéro puis décline le suivant (single_apero).
    b1 = create_apero(db, squad_b, bravo, at(YEAR, 9, 1, 9, 0), at(YEAR, 10, 2, 20, 0),
                      AperoStatus.ENDED, 'Bureau', 'uploads/aperos/rcap-b1.jpg')
    participant(db, b1, alpha, 'JOINED', shift(b1.started_at, seconds=180))
    participant(db, b1, bravo, 'JOINED', shift(b1.started_at, seconds=5),
                'uploads/aperos/rcap-b1.jpg')

    b2 = create_apero(db, squad_b, bravo, at(YEAR, 10, 20, 9, 0), at(YEAR, 11, 5, 20, 0),
                      AperoStatus.ENDED, 'Bureau', 'uploads/aperos/rcap-b2.jpg')
    participant(db, b2, alpha, 'DECLINED', shift(b2.started_at, seconds=30))
    participant(db, b2, bravo, 'JOINED', shift(b2.started_at, seconds=5),
                'uploads/aperos/rcap-b2.jpg')

    # A13 : GHOST = dodo (compté comme non-réponse, sans ligne JOINED/DECLINED).
    # Placé après A11 pour ne pas casser la série de présence de 6.
    a13 = create_apero(db, squad_a, charlie, at(YEAR, 12, 20, 8, 0), at(YEAR, 12, 31, 23, 0),
                       AperoStatus.ENDED, 'Dodo')
    participant(db, a13, alpha, 'GHOST', shift(a13.started_at, hours=4))

    # Squad D : un seul apéro rejoint, initiateur (réaction null).
    s1 = create_apero(db, squad_d, single, at(YEAR, 3, 1, 10, 0), at(YEAR, 3, 20, 20, 0),
                      AperoStatus.ENDED, 'Solo', 'uploads/aperos/rcap-s1.jpg')
    participant(db, s1, single, 'JOINED', shift(s1.started_at, seconds=5),
                'uploads/aperos/rcap-s1.jpg')

    # Captures Bardex : A révélée, B révélée (meilleure rareté), C non révélée.
    db.add(UserBarCapture(
        user_id=alpha.id, bar_id=bar_a.id, captured_at=at(YEAR, 6, 18, 21, 0),
        reward_pills_awarded=1, trophies_awarded=0,
        revealed_at=at(YEAR, 6, 18, 21, 5),
    ))
    db.add(UserBarCapture(
        user_id=alpha.id, bar_id=bar_b.id, captured_at=at(YEAR, 7, 20, 21, 0),
        reward_pills_awarded=1, trophies_awarded=0,
        revealed_at=at(YEAR, 7, 20, 21, 5),
    ))
    db.add(UserBarCapture(
        user_id=alpha.id, bar_id=bar_c.id, captured_at=at(YEAR, 9, 1, 21, 0),
        reward_pills_awarded=1, trophies_awarded=0, revealed_at=None,
    ))

    # Apéro ouvert de l'année courante : sans réponse, il doit être ignoré.
    now = datetime.now(timezone.utc)
    open_apero = Apero(
        squad_id=squad_a.id,
        creator_id=bravo.id,
        location_name='Ouvert',
        latitude=48.8566,
        longitude=2.3522,
        created_at=now,
        status=AperoStatus.ACTIVE,
        started_at=now + timedelta(hours=1),
        ended_at=None,
    )
    db.add(open_apero)
    db.flush()

    db.commit()

    joined_rows = (
        db.query(Apero.started_at)
        .join(AperoParticipant, AperoParticipant.apero_id == Apero.id)
        .filter(
            AperoParticipant.user_id == alpha.id,
            AperoParticipant.status == ParticipationStatus.JOINED,
            Apero.status.in_([AperoStatus.ACTIVE, AperoStatus.ENDED]),
            Apero.started_at.isnot(None),
        )
        .all()
    )
    alpha_dates = []
    alpha_hours = []
    for (started_at,) in joined_rows:
        local = started_at.astimezone(PARIS)
        if local.year == YEAR:
            alpha_dates.append(local.date().isoformat())
            alpha_hours.append(local.hour)

    print(json.dumps({
        'year': YEAR,
        'squadA': squad_a.id,
        'squadB': squad_b.id,
        'squadC': squad_c.id,
        'squadD': squad_d.id,
        'users': {
            'alpha': alpha.id,
            'bravo': bravo.id,
            'charlie': charlie.id,
            'delta': delta.id,
            'outsider': outsider.id,
            'single': single.id,
        },
        'barAId': bar_a.id,
        'barBId': bar_b.id,
        'barAThumb': bar_a.thumb_path,
        'barBThumb': bar_b.thumb_path,
        'firstStarted': paris_iso(a1.started_at),
        'lastStarted': paris_iso(a11.started_at),
        'streakFrom': paris_iso(a6.started_at),
        'streakTo': paris_iso(a11.started_at),
        'unansweredFrom': paris_iso(a4.started_at),
        'unansweredTo': paris_iso(a5.started_at),
        'hibernationFrom': paris_iso(b1.started_at),
        'hibernationTo': paris_iso(a9.started_at),
        'singleStarted': paris_iso(s1.started_at),
        'b2CapturedAt': paris_iso(at(YEAR, 7, 20, 21, 0)),
        'openAperoId': open_apero.id,
        'alphaJoinedDates': sorted(alpha_dates),
        'alphaJoinedHours': alpha_hours,
    }))
finally:
    db.close()
`;
}

export function purgeRecapFixture(): void {
    runPython(PURGE_SCRIPT);
}

export function createRecapFixture(year: number): RecapFixture {
    const output = runPython(buildCreateScript(year));
    return JSON.parse(lastJsonLine(output)) as RecapFixture;
}
