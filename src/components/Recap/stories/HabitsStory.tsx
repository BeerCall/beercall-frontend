/**
 * Story 7 — habitudes : jour et heure favoris, réaction au comptoir.
 * Affichée si `apero_count ≥ 2` et qu'au moins un bloc existe ; la réaction
 * est masquée si nulle (contrat §14.9, « le plus rapide au comptoir »).
 */

import type {
    RecapFavoriteHour,
    RecapFavoriteWeekday,
    RecapReaction,
} from '../../../types/recap';
import {
    HABITS_COPY,
    formatDuration,
    formatHour,
    formatWeekday,
} from '../../../lib/recapCopy';
import {StoryBody} from './StoryKit';

interface HabitsStoryProps {
    weekday: RecapFavoriteWeekday | null;
    hour: RecapFavoriteHour | null;
    reaction: RecapReaction | null;
}

export default function HabitsStory({weekday, hour, reaction}: HabitsStoryProps) {
    const weekdayName = weekday ? formatWeekday(weekday.weekday) : '';
    const hourLabel = hour ? formatHour(hour.hour) : '';

    return (
        <StoryBody>
            <div className="text-5xl" aria-hidden="true">🕰️</div>

            {weekday && weekdayName ? (
                <div>
                    <p className="text-2xl font-black tracking-tight text-white">
                        {HABITS_COPY.weekday(weekdayName)}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white/70">
                        {HABITS_COPY.weekdayCount(weekday.apero_count)}
                    </p>
                </div>
            ) : null}

            {hour && hourLabel ? (
                <div>
                    <p className="text-2xl font-black tracking-tight text-white">
                        {HABITS_COPY.hour(hourLabel)}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white/70">
                        {HABITS_COPY.hourCount(hour.apero_count)}
                    </p>
                </div>
            ) : null}

            {reaction ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-3">
                    <p className="text-sm font-black tracking-[0.18em] text-amber-300 uppercase">
                        {HABITS_COPY.reactionTitle}
                    </p>
                    <p className="mt-1 text-4xl leading-none font-black tracking-tight text-amber-200">
                        {formatDuration(reaction.best_seconds)}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white/80">
                        {HABITS_COPY.reactionAverage(formatDuration(reaction.average_seconds))}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-white/60">
                        {HABITS_COPY.reactionSamples(reaction.sample_count)}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-amber-200/90">
                        {HABITS_COPY.reactionTaunt}
                    </p>
                </div>
            ) : null}
        </StoryBody>
    );
}
