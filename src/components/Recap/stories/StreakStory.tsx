/**
 * Story 8 — plus longue série d'apéros sans en rater un.
 * Affichée si `longest_streak.count ≥ 2` (contrat §14.9).
 */

import type {RecapStreak} from '../../../types/recap';
import {STREAK_COPY, formatDayMonth} from '../../../lib/recapCopy';
import SquadIcon from '../../UI/SquadIcon';
import {Counter, StoryBody} from './StoryKit';

interface StreakStoryProps {
    streak: RecapStreak;
    timeZone: string;
    reducedMotion: boolean;
}

export default function StreakStory({streak, timeZone, reducedMotion}: StreakStoryProps) {
    const from = formatDayMonth(streak.from_at, timeZone);
    const to = formatDayMonth(streak.to_at, timeZone);

    return (
        <StoryBody>
            <div className="text-5xl" aria-hidden="true">🎯</div>

            <div>
                <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                    {STREAK_COPY.title}
                </p>
                <p className="mt-1 text-6xl leading-none font-black tracking-tight text-white">
                    <Counter value={streak.count} reducedMotion={reducedMotion}/>
                </p>
                <p className="mt-1 text-base font-bold text-white/80">
                    {STREAK_COPY.count(streak.count)}
                </p>
                <p className="mt-1 flex items-center justify-center gap-1 text-sm font-semibold text-amber-200/90">
                    <SquadIcon squadKey={streak.squad.icon} size={14}/>
                    {STREAK_COPY.inSquad(streak.squad.name)}
                </p>
            </div>

            <div>
                <p className="text-sm font-medium text-white/70">
                    {from && to ? STREAK_COPY.range(from, to) : STREAK_COPY.subtitle}
                </p>
                <p className="mt-1 text-sm font-semibold text-white/60">{STREAK_COPY.subtitle}</p>
            </div>
        </StoryBody>
    );
}
