/**
 * Récap annuel — support des parcours UI E2E (lot E1).
 *
 * Aucun test n'est déclaré ici. Seules des fixtures antidatées (via
 * `recapApiFixtures`) et des helpers de navigation par rôles/aria-labels :
 * jamais de dépendance à la structure DOM de l'en-tête des stories.
 *
 * Toutes les années sont relatives à la date d'exécution (N, N−1), jamais un
 * littéral : les valeurs calendaires affichées sont recalculées depuis l'API
 * réelle, les fixtures restant la source des nombres.
 *
 * ⚠️ `page.clock.setFixedTime` (figures d'ouverture) fige `Date.now()` sans
 * toucher aux minuteurs. Or `StoryViewer` s'appuie sur `Date.now()` pour
 * supprimer le tap d'un maintien/glissement (`suppressTapUntilRef`) : sous
 * horloge figée, cette fenêtre ne s'écoule jamais et **tout tap resterait
 * bloqué après un maintien ou un drag**. Règle : sous horloge figée,
 * uniquement des clics brefs (jamais de maintien ni de swipe) ; les gestes
 * réels se testent sans horloge figée.
 */
import {expect, type Page} from './base';
import {runPython} from './backendState';
import type {APIRequestContext} from '@playwright/test';

export const RECAP_TIMEZONE = 'Europe/Paris';

/** Année courante dans le fuseau de l'appareil (config Playwright : Europe/Paris). */
export function parisYear(now: Date = new Date()): number {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: RECAP_TIMEZONE,
        year: 'numeric',
    }).formatToParts(now);
    return Number(parts.find((part) => part.type === 'year')?.value);
}

/** Année des fixtures : N−1, toujours relative à l'exécution. */
export function recapYear(): number {
    return parisYear() - 1;
}

/** Instant figé en décembre de l'année courante (période d'ouverture). */
export function decemberInstant(): string {
    return `${parisYear()}-12-05T12:00:00Z`;
}

/** Instant figé hors période (mars) : aucune entrée mise en avant. */
export function offSeasonInstant(): string {
    return `${parisYear()}-03-10T12:00:00Z`;
}

/** Date seule `YYYY-MM-DD` → « 29 décembre » (contrat §14.2 : UTC). */
export function formatDateOnly(dateOnly: string): string {
    return new Intl.DateTimeFormat('fr-FR', {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
    }).format(new Date(`${dateOnly}T00:00:00Z`));
}

/** Date seule `YYYY-MM-DD` → « jeudi 6 février ». */
export function formatDateOnlyWithWeekday(dateOnly: string): string {
    return new Intl.DateTimeFormat('fr-FR', {
        day: 'numeric',
        month: 'long',
        weekday: 'long',
        timeZone: 'UTC',
    }).format(new Date(`${dateOnly}T00:00:00Z`));
}

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

/**
 * Squad à deux membres, aucun apéro de l'année, mais des capsules dépensées :
 * seule la story « La boutique » doit rester affichable (contrat §14.9).
 */
export function createBoutiqueOnlySquad(): number {
    const output = runPython(`
from db.database import SessionLocal
from models.squad import Squad, squad_members
from models.user import User
db = SessionLocal()
try:
    alpha = db.query(User).filter(User.username == 'RcapAlpha').one()
    bravo = db.query(User).filter(User.username == 'RcapBravo').one()
    squad = Squad(
        name='Rcap Boutique',
        icon='wine',
        color='#A855F7',
        invite_code='rcap-boutique',
    )
    db.add(squad)
    db.flush()
    db.execute(squad_members.insert().values(user_id=alpha.id, squad_id=squad.id))
    db.execute(squad_members.insert().values(user_id=bravo.id, squad_id=squad.id))
    db.commit()
    print('BOUTIQUE_ID=' + str(squad.id))
finally:
    db.close()
`);
    const match = output.match(/BOUTIQUE_ID=(\d+)/);
    if (!match) throw new Error(`Création de la squad boutique impossible : ${output}`);
    return Number(match[1]);
}

/**
 * La fixture principale fournit déjà une révélation Bardex en attente pour
 * Alpha : la capture du bar « e2e-recap-cache » reste `revealed_at IS NULL`.
 * Le BardexRevealHost a donc de quoi s'afficher, et doit rester suspendu sous
 * le récap (C2) sans fixture supplémentaire.
 */

/**
 * Retire la révélation en attente d'Alpha pour les parcours qui ne testent pas
 * l'hôte Bardex : sinon son overlay plein écran intercepte les clics.
 * Les captures non révélées ne sont pas comptées par le récap : les totaux de
 * la fixture restent identiques (2 cartes révélées).
 */
export function removePendingReveals(): void {
    runPython(`
from db.database import SessionLocal
from models.bardex import UserBarCapture
from models.user import User
db = SessionLocal()
try:
    alpha = db.query(User).filter(User.username == 'RcapAlpha').one()
    db.query(UserBarCapture).filter(
        UserBarCapture.user_id == alpha.id,
        UserBarCapture.revealed_at.is_(None),
    ).delete(synchronize_session=False)
    db.commit()
    print('PENDING_REMOVED')
finally:
    db.close()
`);
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

export interface PersonalRecapBody {
    period: {year: number; timezone: string; is_partial: boolean};
    available_years: number[];
    totals: {apero_count: number};
    rush_week: {start_date: string; end_date: string; apero_count: number} | null;
    peak_day: {date: string; apero_count: number} | null;
}

interface SquadRecapBody {
    squad: {id: string; name: string};
    member_count: number;
    apero_count: number;
}

function authHeader(token: string): Record<string, string> {
    return {Authorization: `Bearer ${token}`};
}

/** Récap perso réellement renvoyé par l'API (source des libellés calendaires). */
export async function fetchPersonal(
    request: APIRequestContext,
    token: string,
    year: number,
): Promise<PersonalRecapBody> {
    const response = await request.get(
        `/api/recap/me?year=${year}&tz=${RECAP_TIMEZONE}`,
        {headers: authHeader(token)},
    );
    expect(response.status(), 'GET /api/recap/me').toBe(200);
    return (await response.json()) as PersonalRecapBody;
}

/** Classements réels d'une squad. */
export async function fetchSquad(
    request: APIRequestContext,
    token: string,
    squadId: number,
    year: number,
): Promise<SquadRecapBody> {
    const response = await request.get(
        `/api/recap/squads/${squadId}?year=${year}&tz=${RECAP_TIMEZONE}`,
        {headers: authHeader(token)},
    );
    expect(response.status(), `GET /api/recap/squads/${squadId}`).toBe(200);
    return (await response.json()) as SquadRecapBody;
}

/* ------------------------------------------------------------------ */
/* Navigation des stories (rôles et aria-labels uniquement)            */
/* ------------------------------------------------------------------ */

/** Dialogue des stories. */
export function recapDialog(page: Page) {
    return page.getByRole('dialog');
}

/** Titre de la story courante (h2 du cadre, `aria-live`). */
export function storyHeading(page: Page) {
    return page.getByRole('heading', {level: 2});
}

/** Bouton pause du lecteur (« Mettre en pause » / « Reprendre la lecture »). */
export function pauseButton(page: Page) {
    return page.getByRole('button', {name: /Mettre en pause|Reprendre la lecture/});
}

/** Pause explicite : fige l'auto-avance pendant une suite d'assertions. */
export async function pausePlayback(page: Page): Promise<void> {
    const button = page.getByRole('button', {name: 'Mettre en pause'});
    if ((await button.count()) === 0) return;
    await button.click();
    await expect(page.getByRole('button', {name: 'Reprendre la lecture'})).toBeVisible();
}

/**
 * Avance par taps jusqu'à la story attendue (condition d'affichage comprise
 * dans les données) : aucune dépendance au nombre de cartes intermédiaires.
 */
export async function advanceTo(
    page: Page,
    title: RegExp | string,
    maxTaps = 30,
): Promise<void> {
    const heading = storyHeading(page);
    for (let tap = 0; tap < maxTaps; tap += 1) {
        const current = (await heading.textContent().catch(() => '')) ?? '';
        if (typeof title === 'string' ? current.includes(title) : title.test(current)) return;
        const next = page.getByRole('button', {name: 'Story suivante'});
        if ((await next.count()) === 0) break;
        await next.click();
    }
    // Échec explicite et lisible si la story n'existe pas dans ces données.
    await expect(storyHeading(page)).toHaveText(title);
}

/** Rejoue depuis l'intro après la carte finale. */
export async function expectIntro(page: Page, year: number): Promise<void> {
    await expect(storyHeading(page)).toHaveText(`Ton année BeerCall ${year}`);
}
