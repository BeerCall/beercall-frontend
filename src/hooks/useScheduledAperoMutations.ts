import {useMutation, useQueryClient} from '@tanstack/react-query';
import {api} from '../lib/api';

/**
 * `location_name` porte le nom de l'apéro (toujours requis) ; le lieu est
 * facultatif. Avec un bar Bardex, le serveur impose lat/lng ; sinon le point
 * choisi sur la carte est envoyé.
 */
export type ScheduleAperoPayload =
    | {location_name: string; bar_id: string; scheduled_for: string}
    | {location_name: string; latitude: number; longitude: number; scheduled_for: string};

export function useScheduledAperoMutations(squadId: string) {
    const queryClient = useQueryClient();
    const refresh = () => queryClient.invalidateQueries({queryKey: ['squad', squadId]});
    const scheduleApero = useMutation({
        mutationFn: (payload: ScheduleAperoPayload) =>
            api.post(`/squads/${squadId}/scheduled-beer-calls/`, payload),
        onSuccess: refresh,
    });
    return {scheduleApero};
}
