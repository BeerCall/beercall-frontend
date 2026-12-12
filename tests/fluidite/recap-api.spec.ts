import { expect, test } from './base';
import { runPython } from './backendState';
import {
    createRecapFixture,
    purgeRecapFixture,
    RECAP_PASSWORD,
    RECAP_USERS,
} from './recapApiFixtures';

type Api = import('@playwright/test').APIRequestContext;

interface Tokens {
    accessToken: string;
}

interface SquadRefBody {
    id: string;
    name: string;
    icon: string;
    color: string;
}

interface UserBody {
    id: string;
    username: string;
    avatar_sprites: Record<string, unknown>;
}

interface PeriodBody {
    year: number;
    timezone: string;
    from: string;
    to: string;
    as_of: string;
    is_partial: boolean;
}

interface TotalsBody {
    apero_count: number;
    hosted_count: number;
    declined_count: number;
    unanswered_count: number;
    night_count: number;
    friend_count: number;
    squad_count: number;
    bar_count: number;
    city_count: number;
}

interface MomentBody {
    started_at: string;
    place_name: string | null;
    squad: SquadRefBody;
}

interface StreakBody {
    count: number;
    squad: SquadRefBody;
    from_at: string;
    to_at: string;
}

interface PersonalBody {
    period: PeriodBody;
    available_years: number[];
    me: UserBody;
    squads: Array<SquadRefBody & {my_apero_count: number; member_count: number}>;
    totals: TotalsBody;
    first_apero: MomentBody | null;
    last_apero: MomentBody | null;
    best_friends: Array<{
        rank: number;
        user: UserBody;
        shared_count: number;
        last_shared_at: string;
    }>;
    rush_week: {start_date: string; end_date: string; apero_count: number} | null;
    peak_day: {date: string; apero_count: number} | null;
    favorite_place: {
        kind: 'bar' | 'name';
        name: string;
        visit_count: number;
        bar_id: string | null;
        icon: string | null;
        city: string | null;
        thumb_url: string | null;
    } | null;
    bardex: {
        capture_count: number;
        best_card: {
            bar_id: string;
            name: string;
            icon: string;
            city: string;
            rarity: string;
            rarity_label: string;
            thumb_url: string | null;
            captured_at: string;
        } | null;
    };
    favorite_weekday: {weekday: number; apero_count: number} | null;
    favorite_hour: {hour: number; apero_count: number} | null;
    reaction: {average_seconds: number; best_seconds: number; sample_count: number} | null;
    longest_streak: StreakBody | null;
    unanswered_streak: StreakBody | null;
    hibernation: {days: number; from_at: string; to_at: string} | null;
}

interface SquadBody {
    period: PeriodBody;
    squad: SquadRefBody;
    me_id: string;
    member_count: number;
    apero_count: number;
    players: Array<{
        rank: number;
        user: UserBody;
        score: number;
        hosted_count: number;
        joined_count: number;
        declined_count: number;
    }>;
    piscine: Array<{
        rank: number;
        user: UserBody;
        declined_count: number;
        ratio: number | null;
    }>;
    spenders: Array<{
        rank: number;
        user: UserBody;
        capsules: number;
        item_count: number;
    }>;
    hibernation: Array<{
        rank: number | null;
        user: UserBody;
        state: 'ranked' | 'single_apero' | 'never_came';
        days: number | null;
        from_at: string | null;
        to_at: string | null;
    }>;
}

const AVATAR_MISSING = {
    hash: null,
    head_url: null,
    portrait_url: null,
    body_url: null,
    pending: false,
    status: 'missing',
};

function parisYear(): number {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Europe/Paris',
        year: 'numeric',
    }).formatToParts(new Date());
    return Number(parts.find((part) => part.type === 'year')?.value);
}

function isoDate(year: number, month: number, day: number): string {
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function dateKey(day: Date): string {
    return isoDate(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
}

function bestCount(keys: string[], counts: Map<string, number>): string {
    let best = keys[0];
    for (const key of keys.slice(1)) {
        if ((counts.get(key) ?? 0) > (counts.get(best) ?? 0)) best = key;
    }
    return best;
}

/** Semaine rush attendue, recalculée depuis les dates réelles de la fixture. */
function expectedRush(dates: string[], year: number): {
    start_date: string;
    end_date: string;
    apero_count: number;
} {
    const counts = new Map<string, number>();
    for (const value of dates) {
        const day = new Date(`${value}T00:00:00Z`);
        const monday = new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * 86_400_000);
        const key = dateKey(monday);
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const monday = bestCount([...counts.keys()].sort(), counts);
    const sunday = dateKey(new Date(new Date(`${monday}T00:00:00Z`).getTime() + 6 * 86_400_000));
    const yearStart = `${year}-01-01`;
    const yearEnd = `${year}-12-31`;
    return {
        start_date: monday < yearStart ? yearStart : monday,
        end_date: sunday > yearEnd ? yearEnd : sunday,
        apero_count: counts.get(monday) ?? 0,
    };
}

function expectedPeakDay(dates: string[]): {date: string; apero_count: number} {
    const counts = new Map<string, number>();
    for (const value of dates) counts.set(value, (counts.get(value) ?? 0) + 1);
    const day = bestCount([...counts.keys()].sort(), counts);
    return {date: day, apero_count: counts.get(day) ?? 0};
}

function expectedFavoriteWeekday(dates: string[]): {weekday: number; apero_count: number} {
    const counts = new Map<number, number>();
    for (const value of dates) {
        const weekday = ((new Date(`${value}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
        counts.set(weekday, (counts.get(weekday) ?? 0) + 1);
    }
    const weekdays = [...counts.keys()].sort((left, right) => left - right);
    let best = weekdays[0];
    for (const weekday of weekdays.slice(1)) {
        if ((counts.get(weekday) ?? 0) > (counts.get(best) ?? 0)) best = weekday;
    }
    return {weekday: best, apero_count: counts.get(best) ?? 0};
}

function expectedFavoriteHour(hours: number[]): {hour: number; apero_count: number} {
    const counts = new Map<number, number>();
    for (const value of hours) counts.set(value, (counts.get(value) ?? 0) + 1);
    const values = [...counts.keys()].sort((left, right) => left - right);
    let best = values[0];
    for (const hour of values.slice(1)) {
        if ((counts.get(hour) ?? 0) > (counts.get(best) ?? 0)) best = hour;
    }
    return {hour: best, apero_count: counts.get(best) ?? 0};
}

async function login(request: Api, username: string): Promise<Tokens> {
    const response = await request.post('/api/auth/token/', {
        form: {username, password: RECAP_PASSWORD},
    });
    expect(response.ok(), `login ${username}: ${response.status()}`).toBeTruthy();
    const body = (await response.json()) as {access_token: string};
    return {accessToken: body.access_token};
}

function auth(tokens: Tokens): Record<string, string> {
    return {Authorization: `Bearer ${tokens.accessToken}`};
}

function usernames(entries: {user: UserBody}[]): string[] {
    return entries.map((entry) => entry.user.username);
}

const FORBIDDEN_KEYS = [
    'push_token',
    'hashed_password',
    'password',
    'latitude',
    'longitude',
    'address',
    'excuse',
    'photo_path',
    'invite_code',
    'email',
];

test('Récap annuel — contrat API (perso, squads, erreurs, cas limites)', async ({request}) => {
    const currentYear = parisYear();
    const year = currentYear - 1;

    try {
        const data = createRecapFixture(year);
        const squadA = `sq_${data.squadA}`;
        const squadRefA: SquadRefBody = {
            id: squadA,
            name: 'Rcap Squad A',
            icon: 'beer',
            color: '#FFCC00',
        };

        const alpha = await login(request, RECAP_USERS.alpha);
        const outsider = await login(request, RECAP_USERS.outsider);
        const single = await login(request, RECAP_USERS.single);

        await test.step('Récap perso : chiffres, tris, égalités et dates', async () => {
            const response = await request.get(
                `/api/recap/me?year=${year}&tz=Europe/Paris`,
                {headers: auth(alpha)},
            );
            expect(response.status()).toBe(200);
            expect(response.headers()['cache-control']).toBe('no-store');
            const body = (await response.json()) as PersonalBody;

            expect(body.period.year).toBe(year);
            expect(body.period.timezone).toBe('Europe/Paris');
            expect(body.period.from).toBe(`${year}-01-01T00:00:00+01:00`);
            expect(body.period.to).toBe(`${year + 1}-01-01T00:00:00+01:00`);
            expect(body.period.is_partial).toBe(false);
            expect(Math.abs(Date.now() - new Date(body.period.as_of).getTime())).toBeLessThan(60_000);
            expect(body.available_years).toEqual(
                year - 1 >= 2024 ? [year, year - 1] : [year],
            );
            expect(body.me).toEqual({
                id: `u_${data.users.alpha}`,
                username: 'RcapAlpha',
                avatar_sprites: AVATAR_MISSING,
            });

            expect(body.squads.map((squad) => squad.name)).toEqual([
                'Rcap Squad A',
                'Rcap Squad B',
                'Rcap Solo',
            ]);
            expect(body.squads.map((squad) => squad.my_apero_count)).toEqual([10, 1, 0]);
            expect(body.squads.map((squad) => squad.member_count)).toEqual([4, 2, 1]);

            expect(body.totals).toEqual({
                apero_count: 11,
                // A14 (programmé par Alpha, démarré par Bravo) compte comme lancé.
                hosted_count: 5,
                declined_count: 1,
                // A4/A5 sans ligne + A13 GHOST + A14 sans ligne : dodos clos.
                unanswered_count: 4,
                night_count: 2,
                friend_count: 3,
                squad_count: 2,
                bar_count: 2,
                city_count: 2,
            });

            expect(body.first_apero).toEqual({
                started_at: data.firstStarted,
                place_name: 'Le Comptoir E2E',
                squad: squadRefA,
            });
            expect(body.last_apero).toEqual({
                started_at: data.lastStarted,
                place_name: 'La Cave E2E',
                squad: squadRefA,
            });

            expect(usernames(body.best_friends)).toEqual([
                'RcapBravo',
                'RcapCharlie',
                'RcapDelta',
            ]);
            expect(body.best_friends.map((friend) => friend.shared_count)).toEqual([11, 9, 6]);
            expect(body.best_friends.map((friend) => friend.rank)).toEqual([1, 2, 3]);

            expect(body.rush_week).toEqual(expectedRush(data.alphaJoinedDates, year));
            expect(body.peak_day).toEqual(expectedPeakDay(data.alphaJoinedDates));
            expect(body.favorite_weekday).toEqual(expectedFavoriteWeekday(data.alphaJoinedDates));
            expect(body.favorite_hour).toEqual(expectedFavoriteHour(data.alphaJoinedHours));

            expect(body.favorite_place).toEqual({
                kind: 'bar',
                name: 'Le Comptoir E2E',
                visit_count: 6,
                bar_id: data.barAId,
                icon: '🍺',
                city: 'Lille',
                thumb_url: data.barAThumb,
            });
            expect(body.bardex.capture_count).toBe(2);
            expect(body.bardex.best_card).toEqual({
                bar_id: data.barBId,
                name: 'La Cave E2E',
                icon: '🍷',
                city: 'Roubaix',
                rarity: 'epic',
                rarity_label: 'Épique',
                thumb_url: data.barBThumb,
                captured_at: data.b2CapturedAt,
            });

            // Initiateur exclu : 7 échantillons, pas 10 (A1/A6/A8/A10).
            expect(body.reaction).toEqual({
                average_seconds: 189,
                best_seconds: 0,
                sample_count: 7,
            });
            expect(body.longest_streak).toEqual({
                count: 6,
                squad: squadRefA,
                from_at: data.streakFrom,
                to_at: data.streakTo,
            });
            expect(body.unanswered_streak).toEqual({
                count: 2,
                squad: squadRefA,
                from_at: data.unansweredFrom,
                to_at: data.unansweredTo,
            });
            // B1 (squad B) coupe l'écart : plus grand trou 02/10 → 29/12.
            expect(body.hibernation).toEqual({
                days: 88,
                from_at: data.hibernationFrom,
                to_at: data.hibernationTo,
            });

            const serialized = JSON.stringify(body).toLowerCase();
            for (const key of FORBIDDEN_KEYS) {
                expect(serialized).not.toContain(key);
            }
        });

        await test.step('Classements de squad : rangs, égalités, états', async () => {
            const response = await request.get(
                `/api/recap/squads/${squadA}?year=${year}&tz=Europe/Paris`,
                {headers: auth(alpha)},
            );
            expect(response.status()).toBe(200);
            expect(response.headers()['cache-control']).toBe('no-store');
            const body = (await response.json()) as SquadBody;

            expect(body.period.year).toBe(year);
            expect(body.squad).toEqual(squadRefA);
            expect(body.me_id).toBe(`u_${data.users.alpha}`);
            expect(body.member_count).toBe(4);
            expect(body.apero_count).toBe(14);

            expect(usernames(body.players)).toEqual([
                'RcapBravo',
                'RcapAlpha',
                'RcapCharlie',
                'RcapDelta',
            ]);
            // Alpha : 5 créés (dont A14 non rejoint) et 10 rejoints → 550.
            expect(body.players.map((entry) => entry.score)).toEqual([565, 550, 485, 325]);
            expect(body.players.map((entry) => entry.rank)).toEqual([1, 2, 3, 4]);
            expect(body.players.map((entry) => entry.hosted_count)).toEqual([4, 5, 3, 2]);
            expect(body.players.map((entry) => entry.joined_count)).toEqual([12, 10, 11, 7]);
            expect(body.players.map((entry) => entry.declined_count)).toEqual([1, 0, 1, 3]);

            expect(usernames(body.piscine)).toEqual([
                'RcapDelta',
                'RcapCharlie',
                'RcapBravo',
                'RcapAlpha',
            ]);
            expect(body.piscine.map((entry) => entry.rank)).toEqual([1, 2, 2, 4]);
            expect(body.piscine.map((entry) => entry.declined_count)).toEqual([3, 1, 1, 0]);
            // Bravo a 12 joints pour 1 refus (A14) ; Charlie 11 pour 1.
            expect(body.piscine.map((entry) => entry.ratio)).toEqual([0.3, 0.0833, 0.0769, 0.0]);

            expect(usernames(body.spenders)).toEqual([
                'RcapAlpha',
                'RcapBravo',
                'RcapCharlie',
                'RcapDelta',
            ]);
            expect(body.spenders.map((entry) => entry.rank)).toEqual([1, 1, 3, 3]);
            expect(body.spenders.map((entry) => entry.capsules)).toEqual([750, 750, 0, 0]);
            expect(body.spenders.map((entry) => entry.item_count)).toEqual([2, 1, 0, 0]);

            expect(usernames(body.hibernation)).toEqual([
                'RcapDelta',
                'RcapAlpha',
                'RcapBravo',
                'RcapCharlie',
            ]);
            expect(body.hibernation.map((entry) => entry.state)).toEqual([
                'ranked',
                'ranked',
                'ranked',
                'ranked',
            ]);
            expect(body.hibernation.map((entry) => entry.days)).toEqual([168, 124, 124, 124]);
            expect(body.hibernation.map((entry) => entry.rank)).toEqual([1, 2, 2, 2]);

            const serialized = JSON.stringify(body).toLowerCase();
            for (const key of FORBIDDEN_KEYS) {
                expect(serialized).not.toContain(key);
            }
        });

        await test.step('Squad B, squad à 1 membre et squad sans apéro', async () => {
            const squadB = (await (
                await request.get(`/api/recap/squads/${data.squadB}?year=${year}`, {
                    headers: auth(alpha),
                })
            ).json()) as SquadBody;
            expect(squadB.member_count).toBe(2);
            expect(squadB.apero_count).toBe(2);
            expect(usernames(squadB.players)).toEqual(['RcapBravo', 'RcapAlpha']);
            expect(squadB.players.map((entry) => entry.score)).toEqual([160, 35]);
            expect(squadB.piscine.map((entry) => entry.ratio)).toEqual([0.5, 0.0]);
            expect(squadB.spenders.map((entry) => entry.capsules)).toEqual([750, 750]);
            expect(squadB.spenders.map((entry) => entry.rank)).toEqual([1, 1]);
            expect(usernames(squadB.hibernation)).toEqual(['RcapBravo', 'RcapAlpha']);
            expect(squadB.hibernation.map((entry) => entry.state)).toEqual([
                'ranked',
                'single_apero',
            ]);
            expect(squadB.hibernation.map((entry) => entry.days)).toEqual([34, null]);
            expect(squadB.hibernation.map((entry) => entry.rank)).toEqual([1, null]);

            const squadC = (await (
                await request.get(`/api/recap/squads/${data.squadC}?year=${year}`, {
                    headers: auth(alpha),
                })
            ).json()) as SquadBody;
            expect(squadC.member_count).toBe(1);
            expect(squadC.apero_count).toBe(0);
            expect(squadC.players).toHaveLength(1);
            expect(squadC.players[0].score).toBe(0);
            expect(squadC.piscine[0].ratio).toBeNull();
            expect(squadC.piscine[0].rank).toBe(1);
            expect(squadC.spenders[0].capsules).toBe(750);
            expect(squadC.hibernation[0].state).toBe('never_came');
            expect(squadC.hibernation[0].rank).toBeNull();
            expect(squadC.hibernation[0].days).toBeNull();
        });

        await test.step('Un seul apéro rejoint et aucun apéro rejoint', async () => {
            const singleBody = (await (
                await request.get(`/api/recap/me?year=${year}`, {headers: auth(single)})
            ).json()) as PersonalBody;
            expect(singleBody.available_years).toEqual([year]);
            expect(singleBody.totals).toEqual({
                apero_count: 1,
                hosted_count: 1,
                declined_count: 0,
                unanswered_count: 0,
                night_count: 0,
                friend_count: 0,
                squad_count: 1,
                bar_count: 0,
                city_count: 0,
            });
            expect(singleBody.first_apero).toEqual(singleBody.last_apero);
            expect(singleBody.first_apero?.started_at).toBe(data.singleStarted);
            expect(singleBody.first_apero?.place_name).toBe('Solo');
            expect(singleBody.best_friends).toEqual([]);
            expect(singleBody.rush_week?.apero_count).toBe(1);
            expect(singleBody.peak_day).toEqual({
                date: data.singleStarted.slice(0, 10),
                apero_count: 1,
            });
            expect(singleBody.favorite_place).toEqual({
                kind: 'name',
                name: 'Solo',
                visit_count: 1,
                bar_id: null,
                icon: null,
                city: null,
                thumb_url: null,
            });
            expect(singleBody.bardex).toEqual({capture_count: 0, best_card: null});
            expect(singleBody.reaction).toBeNull();
            expect(singleBody.longest_streak).toEqual({
                count: 1,
                squad: singleBody.first_apero?.squad,
                from_at: data.singleStarted,
                to_at: data.singleStarted,
            });
            expect(singleBody.unanswered_streak).toBeNull();
            expect(singleBody.hibernation).toBeNull();

            const empty = (await (
                await request.get(`/api/recap/me?year=${year}`, {headers: auth(outsider)})
            ).json()) as PersonalBody;
            expect(empty.available_years).toEqual([]);
            expect(empty.squads).toEqual([]);
            expect(empty.totals).toEqual({
                apero_count: 0,
                hosted_count: 0,
                declined_count: 0,
                unanswered_count: 0,
                night_count: 0,
                friend_count: 0,
                squad_count: 0,
                bar_count: 0,
                city_count: 0,
            });
            expect(empty.first_apero).toBeNull();
            expect(empty.last_apero).toBeNull();
            expect(empty.best_friends).toEqual([]);
            expect(empty.rush_week).toBeNull();
            expect(empty.peak_day).toBeNull();
            expect(empty.favorite_place).toBeNull();
            expect(empty.bardex).toEqual({capture_count: 0, best_card: null});
            expect(empty.favorite_weekday).toBeNull();
            expect(empty.favorite_hour).toBeNull();
            expect(empty.reaction).toBeNull();
            expect(empty.longest_streak).toBeNull();
            expect(empty.unanswered_streak).toBeNull();
            expect(empty.hibernation).toBeNull();
        });

        await test.step('Année courante, apéro ouvert ignoré et aucune écriture', async () => {
            const omitted = await request.get('/api/recap/me', {headers: auth(alpha)});
            expect(omitted.status()).toBe(200);
            const omittedBody = (await omitted.json()) as PersonalBody;
            expect(omittedBody.period.year).toBe(currentYear);
            expect(omittedBody.period.is_partial).toBe(true);
            expect(omittedBody.period.timezone).toBe('Europe/Paris');
            expect(omittedBody.totals.apero_count).toBe(0);
            expect(omittedBody.totals.unanswered_count).toBe(0);
            expect(omittedBody.unanswered_streak).toBeNull();
            expect(omittedBody.longest_streak).toBeNull();
            expect(omittedBody.first_apero).toBeNull();

            const explicit = await request.get(`/api/recap/me?year=${currentYear}`, {
                headers: auth(alpha),
            });
            expect(explicit.status()).toBe(200);

            const openState = runPython(`
from db.database import SessionLocal
from models.apero import Apero
db = SessionLocal()
try:
    apero = db.get(Apero, ${data.openAperoId})
    print('OPEN=' + apero.status.name + '|' + str(apero.ended_at))
finally:
    db.close()
`);
            expect(openState.trim()).toBe('OPEN=ACTIVE|None');
        });

        await test.step('Fuseaux : repli silencieux et fuseau valide', async () => {
            const absent = await request.get(`/api/recap/me?year=${year}`, {
                headers: auth(alpha),
            });
            expect(absent.status()).toBe(200);
            expect(((await absent.json()) as PersonalBody).period.timezone).toBe('Europe/Paris');

            const unknown = await request.get(`/api/recap/me?year=${year}&tz=Not/AZone`, {
                headers: auth(alpha),
            });
            expect(unknown.status()).toBe(200);
            expect(((await unknown.json()) as PersonalBody).period.timezone).toBe('Europe/Paris');

            const newYork = await request.get(`/api/recap/me?year=${year}&tz=America/New_York`, {
                headers: auth(alpha),
            });
            expect(newYork.status()).toBe(200);
            const newYorkBody = (await newYork.json()) as PersonalBody;
            expect(newYorkBody.period.timezone).toBe('America/New_York');
            expect(new Date(newYorkBody.period.from).toISOString()).toBe(
                `${year}-01-01T05:00:00.000Z`,
            );
        });

        await test.step('Codes d’erreur, en-têtes et formats d’identifiant', async () => {
            const noAuth = await request.get(`/api/recap/me?year=${year}`);
            expect(noAuth.status()).toBe(401);
            expect((await request.get(`/api/recap/squads/${squadA}`)).status()).toBe(401);

            const tooOld = await request.get('/api/recap/me?year=2023', {headers: auth(alpha)});
            expect(tooOld.status()).toBe(422);
            expect(tooOld.headers()['cache-control']).toBe('no-store');
            expect((await tooOld.json()) as {detail: string}).toEqual({detail: 'Année invalide.'});

            const future = await request.get(`/api/recap/me?year=${currentYear + 1}`, {
                headers: auth(alpha),
            });
            expect(future.status()).toBe(422);
            expect(future.headers()['cache-control']).toBe('no-store');

            const notAnInt = await request.get('/api/recap/me?year=pas-un-entier', {
                headers: auth(alpha),
            });
            expect(notAnInt.status()).toBe(422);

            const boundsBeforeLookup = await request.get(
                '/api/recap/squads/999999999?year=2023',
                {headers: auth(alpha)},
            );
            expect(boundsBeforeLookup.status()).toBe(422);
            expect(boundsBeforeLookup.headers()['cache-control']).toBe('no-store');

            const unknownSquad = await request.get(`/api/recap/squads/999999999?year=${year}`, {
                headers: auth(alpha),
            });
            expect(unknownSquad.status()).toBe(404);
            expect(unknownSquad.headers()['cache-control']).toBe('no-store');
            expect((await unknownSquad.json()) as {detail: string}).toEqual({
                detail: 'Squad introuvable',
            });

            const forbidden = await request.get(`/api/recap/squads/${squadA}?year=${year}`, {
                headers: auth(outsider),
            });
            expect(forbidden.status()).toBe(403);
            expect(forbidden.headers()['cache-control']).toBe('no-store');
            expect((await forbidden.json()) as {detail: string}).toEqual({
                detail: 'Tu ne fais pas partie de cette Squad',
            });

            for (const invalid of ['abc', '0', '-1', 'sq_', '2147483648']) {
                const response = await request.get(
                    `/api/recap/squads/${invalid}?year=${year}`,
                    {headers: auth(alpha)},
                );
                expect(response.status(), invalid).toBe(422);
                expect(response.headers()['cache-control']).toBe('no-store');
                expect((await response.json()) as {detail: string}).toEqual({
                    detail: 'Identifiant de squad invalide.',
                });
            }

            const prefixed = (await (
                await request.get(`/api/recap/squads/${squadA}?year=${year}`, {
                    headers: auth(alpha),
                })
            ).json()) as SquadBody;
            const plain = (await (
                await request.get(`/api/recap/squads/${data.squadA}?year=${year}`, {
                    headers: auth(alpha),
                })
            ).json()) as SquadBody;
            expect(prefixed.squad).toEqual(plain.squad);
            expect(prefixed.apero_count).toBe(plain.apero_count);
            expect(prefixed.players).toEqual(plain.players);
            expect(prefixed.piscine).toEqual(plain.piscine);

            const lowerBound = await request.get('/api/recap/me?year=2024', {
                headers: auth(alpha),
            });
            expect(lowerBound.status()).toBe(200);
        });
    } finally {
        try {
            purgeRecapFixture();
        } catch (error) {
            // Ne jamais masquer l'échec du test par un défaut de nettoyage.
            console.warn('[recap-api] purge des fixtures impossible', error);
        }
    }
});
