import {useQuery} from '@tanstack/react-query';
import {api} from '../lib/api';
import type {PersonalRecap, SquadRecap} from '../types/recap';

/**
 * Fuseau envoyé au backend : celui de l'appareil, avec repli Europe/Paris
 * (même repli que le serveur) pour les navigateurs sans Intl complet.
 */
export const RECAP_TIME_ZONE =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';

/**
 * Clé React Query du contrat §14.9 : `['recap', year, tz, squadId]`.
 * `squadId` vaut null pour le récap perso, l'identifiant numérique sinon.
 */
export function recapQueryKey(year: number, squadId: number | null) {
    return ['recap', year, RECAP_TIME_ZONE, squadId] as const;
}

/** Récap perso, toutes squads confondues (`GET /api/recap/me`). */
export function usePersonalRecap(year: number) {
    return useQuery({
        queryKey: recapQueryKey(year, null),
        queryFn: async () => {
            const response = await api.get<PersonalRecap>('/recap/me', {
                params: {year, tz: RECAP_TIME_ZONE},
            });
            return response.data;
        },
        refetchOnWindowFocus: false,
    });
}

/**
 * Classements d'une squad (`GET /api/recap/squads/{id}`).
 * La requête reste désactivée tant qu'aucune squad n'est choisie.
 */
export function useSquadRecap(squadId: number | null, year: number) {
    return useQuery({
        queryKey: recapQueryKey(year, squadId),
        enabled: squadId !== null,
        queryFn: async () => {
            if (squadId === null) throw new Error('Squad requise pour ce récap.');
            const response = await api.get<SquadRecap>(`/recap/squads/${squadId}`, {
                params: {year, tz: RECAP_TIME_ZONE},
            });
            return response.data;
        },
        refetchOnWindowFocus: false,
    });
}
