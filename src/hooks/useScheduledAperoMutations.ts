import {useMutation, useQueryClient} from '@tanstack/react-query';
import {api} from '../lib/api';

/** Bar Bardex (le serveur ignore lat/lng/location_name) ou lieu libre. */
export type ScheduleAperoPayload =
    | {bar_id: string; scheduled_for: string}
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
