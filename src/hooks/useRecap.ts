import {useQuery} from '@tanstack/react-query';
import {isAxiosError} from 'axios';
import {api} from '../lib/api';
import type {PersonalRecap, SquadRecap} from '../types/recap';

/**
 * Fuseau envoyé au backend : celui de l'appareil, avec repli Europe/Paris
 * (même repli que le serveur) pour les navigateurs sans Intl complet.
 */
export const RECAP_TIME_ZONE =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';

/**
 * Clés React Query du récap. Perso et squad ont des espaces distincts : une
 * requête squad désactivée (squadId null) ne doit jamais lire le récap perso
 * en cache (sinon `spenders` est undefined et l'application plante).
 */
export function personalRecapQueryKey(year: number) {
    return ['recap', 'me', year, RECAP_TIME_ZONE] as const;
}

export function squadRecapQueryKey(year: number, squadId: number | null) {
    return ['recap', 'squad', year, RECAP_TIME_ZONE, squadId] as const;
}

/** Statut HTTP d'une erreur Axios, ou null (réseau, annulation, autre). */
export function recapErrorStatus(error: unknown): number | null {
    return isAxiosError(error) ? error.response?.status ?? null : null;
}

/**
 * Pas de nouvelle tentative sur les 4xx : une squad inconnue (404) ou
 * interdite (403) ne doit pas afficher « Vérifie ta connexion » après sept
 * secondes de retries. Les erreurs réseau/5xx gardent deux reprises.
 */
function shouldRetryRecap(failureCount: number, error: unknown): boolean {
    const status = recapErrorStatus(error);
    if (status !== null && status >= 400 && status < 500) return false;
    return failureCount < 2;
}

/**
 * Récap perso, toutes squads confondues (`GET /api/recap/me`).
 * Désactivé sur `/recap/squad/:id` (le récap squad ne dépend pas du perso).
 * Aucune donnée de remplacement : changer d'année ne montre jamais
 * brièvement le récap d'une autre année.
 */
export function usePersonalRecap(year: number, enabled = true) {
    return useQuery({
        queryKey: personalRecapQueryKey(year),
        enabled,
        queryFn: async () => {
            const response = await api.get<PersonalRecap>('/recap/me', {
                params: {year, tz: RECAP_TIME_ZONE},
            });
            return response.data;
        },
        retry: shouldRetryRecap,
        refetchOnWindowFocus: false,
    });
}

/**
 * Classements d'une squad (`GET /api/recap/squads/{id}`).
 * La requête reste désactivée tant qu'aucune squad n'est choisie. Garder les
 * données précédentes permet de changer de squad sans remonter le viewer à
 * l'intro ni perdre la position sur les stories de classement.
 */
export function useSquadRecap(squadId: number | null, year: number) {
    return useQuery({
        queryKey: squadRecapQueryKey(year, squadId),
        enabled: squadId !== null,
        queryFn: async () => {
            if (squadId === null) throw new Error('Squad requise pour ce récap.');
            const response = await api.get<SquadRecap>(`/recap/squads/${squadId}`, {
                params: {year, tz: RECAP_TIME_ZONE},
            });
            return response.data;
        },
        // Seul un changement de squad à année égale garde les données
        // précédentes (position du viewer) ; changer d'année ne mélange rien.
        placeholderData: (previousData, previousQuery) =>
            previousQuery?.queryKey[2] === year ? previousData : undefined,
        retry: shouldRetryRecap,
        refetchOnWindowFocus: false,
    });
}
