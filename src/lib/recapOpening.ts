/**
 * Règle d'ouverture du Récap annuel — côté front uniquement (contrat §14.9).
 *
 * Heure locale de l'appareil :
 * - décembre  : année N ouverte (récap de l'année en cours, « arrêté au ») ;
 * - janvier   : année N−1 encore ouverte ;
 * - sinon     : pas de bannière, les années passées restent accessibles depuis
 *               le Profil / le sélecteur d'année.
 *
 * Toutes les fonctions sont pures et reçoivent `now` : les E2E peuvent piloter
 * l'horloge sans dépendre de la date réelle d'exécution.
 */

/** Première année servie par le backend. */
export const RECAP_FIRST_YEAR = 2024;

export interface RecapOpening {
    /** Vrai en décembre et janvier (période de mise en avant). */
    isOpen: boolean;
    /** Année mise en avant : N en décembre, N−1 en janvier, sinon N−1. */
    year: number;
}

/** Règle d'ouverture à une date donnée (mois local de l'appareil). */
export function getRecapOpening(now: Date = new Date()): RecapOpening {
    const month = now.getMonth();
    const currentYear = now.getFullYear();
    if (month === 11) return {isOpen: true, year: currentYear};
    if (month === 0) return {isOpen: true, year: currentYear - 1};
    return {isOpen: false, year: currentYear - 1};
}

/**
 * Année demandée par `/recap` quand l'URL ne précise rien : l'année ouverte,
 * ou N−1 hors période.
 */
export function defaultRecapYear(now: Date = new Date()): number {
    return getRecapOpening(now).year;
}

/** Une année est proposée par le sélecteur : dans les bornes et pas N avant décembre. */
export function isRecapYearSelectable(year: number, now: Date = new Date()): boolean {
    if (!isRecapYearInRange(year, now)) return false;
    return !(now.getMonth() < 11 && year === now.getFullYear());
}

/** Bornes du contrat : 2024 ≤ year ≤ année courante. */
export function isRecapYearInRange(year: number, now: Date = new Date()): boolean {
    return Number.isInteger(year) && year >= RECAP_FIRST_YEAR && year <= now.getFullYear();
}

/**
 * Années proposées par le sélecteur : `available_years` du backend, sans
 * l'année courante avant décembre (contrat §14.9). L'ordre décroissant du
 * backend est conservé.
 */
export function availableRecapYears(availableYears: number[], now: Date = new Date()): number[] {
    const currentYear = now.getFullYear();
    const hideCurrentYear = now.getMonth() < 11;
    return availableYears.filter((year) => !(hideCurrentYear && year === currentYear));
}
