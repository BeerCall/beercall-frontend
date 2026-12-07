/**
 * Story 5 — semaine rush (+ jour de pointe).
 * Affichée si `rush_week.apero_count ≥ 2` (contrat §14.9).
 */

import type {RecapPeakDay, RecapRushWeek} from '../../../types/recap';
import {
    RUSH_WEEK_COPY,
    formatDateOnlyRange,
    formatDateOnlyWithWeekday,
    rushWeekLabel,
} from '../../../lib/recapCopy';
import {Counter, StoryBody, Taunt} from './StoryKit';

interface RushWeekStoryProps {
    rushWeek: RecapRushWeek;
    peakDay: RecapPeakDay | null;
    reducedMotion: boolean;
}

export default function RushWeekStory({rushWeek, peakDay, reducedMotion}: RushWeekStoryProps) {
    const range = formatDateOnlyRange(rushWeek.start_date, rushWeek.end_date);

    return (
        <StoryBody>
            <div className="text-5xl" aria-hidden="true">🔥</div>

            <div>
                <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                    {RUSH_WEEK_COPY.title}
                </p>
                <p className="mt-1 text-6xl leading-none font-black tracking-tight text-white">
                    <Counter value={rushWeek.apero_count} reducedMotion={reducedMotion}/>
                </p>
                <p className="mt-1 text-base font-bold text-white/80">
                    {RUSH_WEEK_COPY.weekCount(rushWeek.apero_count)}
                </p>
                <p className="mt-2 text-lg font-black text-white">
                    {rushWeekLabel(rushWeek.start_date)}
                </p>
                {range ? (
                    <p className="mt-0.5 text-sm font-medium text-white/60">{range}</p>
                ) : null}
            </div>

            {peakDay ? (
                <p className="mx-auto max-w-[19rem] text-sm font-semibold text-white/80">
                    {RUSH_WEEK_COPY.peakDay(
                        formatDateOnlyWithWeekday(peakDay.date),
                        peakDay.apero_count,
                    )}
                </p>
            ) : null}

            <Taunt>{RUSH_WEEK_COPY.taunt}</Taunt>
        </StoryBody>
    );
}
