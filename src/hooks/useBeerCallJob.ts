import { useEffect, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

import type { BeerCallJobStatus, BeerCallJobResult } from '../types/api';

/**
 * Rafraîchit tout ce qu'une capture Bardex peut changer : la squad, les
 * révélations en attente, la collection, le catalogue (flag `captured`) et le
 * profil (capsules). Appelé après un job `succeeded`, un start ou un join.
 */
export function invalidateCaptureQueries(queryClient: QueryClient, squadId: string) {
  void queryClient.invalidateQueries({ queryKey: ['squad', squadId] });
  void queryClient.invalidateQueries({ queryKey: ['bardex', 'pending-reveals'] });
  void queryClient.invalidateQueries({ queryKey: ['bardex', 'collection'] });
  void queryClient.invalidateQueries({ queryKey: ['bardex', 'bars'] });
  void queryClient.invalidateQueries({ queryKey: ['bardex', 'bar-stats'] });
  void queryClient.invalidateQueries({ queryKey: ['profile'] });
}

const terminal = (status?: BeerCallJobStatus | null) =>
  status === 'succeeded' || status === 'rejected' || status === 'failed';

export function useBeerCallJob(squadId: string, jobId: string | null, trackingTimeoutMs = 20 * 60 * 1000) {
  const queryClient = useQueryClient();
  const [pausedJob, setPausedJob] = useState<string | null>(null);
  const [resumeCount, setResumeCount] = useState(0);
  const trackingPaused = jobId !== null && pausedJob === jobId;
  const query = useQuery({
    queryKey: ['beer-call-job', squadId, jobId],
    enabled: Boolean(jobId && squadId) && !trackingPaused,
    queryFn: async ({ signal }) => {
      const response = await api.get<BeerCallJobResult>(
        `/squads/${squadId}/beer-calls/jobs/${jobId}`, { signal, timeout: 10000 }
      );
      return response.data;
    },
    retry: false,
  });
  const status = jobId ? query.data?.status ?? null : null;
  const isTerminal = terminal(status);

  useEffect(() => {
    if (!jobId || isTerminal || trackingPaused) return;
    const timer = window.setTimeout(() => setPausedJob(jobId), trackingTimeoutMs);
    return () => window.clearTimeout(timer);
  }, [jobId, isTerminal, trackingPaused, resumeCount, trackingTimeoutMs]);

  useEffect(() => {
    if (status === 'succeeded') {
      invalidateCaptureQueries(queryClient, squadId);
    }
  }, [status, squadId, queryClient]);

  const resumeTracking = () => {
    setPausedJob(null);
    setResumeCount((count) => count + 1);
    if (jobId && squadId) {
      void queryClient.invalidateQueries({ queryKey: ['beer-call-job', squadId, jobId] });
    }
  };

  return {
    status,
    rejectReason: query.data?.reject_reason ?? null,
    trackingUnavailable: Boolean(jobId) && (query.isError || trackingPaused),
    trackingPaused,
    resumeTracking,
  };
}
