/**
 * Story 9 — hibernation (vedette) et série de non-réponses de la squad
 * (secondaire). Affichée si `hibernation.days ≥ 1` ; le secondaire est masqué
 * si `unanswered_streak` est null (contrat §14.9).
 */

import type {RecapHibernation, RecapStreak} from '../../../types/recap';
import {HIBERNATION_COPY, formatDayMonth} from '../../../lib/recapCopy';
import SquadIcon from '../../UI/SquadIcon';
import {Counter, StoryBody, Taunt} from './StoryKit';

interface HibernationStoryProps {
    hibernation: RecapHibernation;
    unansweredStreak: RecapStreak | null;
    timeZone: string;
    reducedMotion: boolean;
}

export default function HibernationStory({
    hibernation,
    unansweredStreak,
    timeZone,
    reducedMotion,
}: HibernationStoryProps) {
    const from = formatDayMonth(hibernation.from_at, timeZone);
    const to = formatDayMonth(hibernation.to_at, timeZone);

    return (
        <StoryBody>
            <div className="text-5xl" aria-hidden="true">😴</div>

            <div>
                <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                    {HIBERNATION_COPY.title}
                </p>
                <p className="mt-1 text-6xl leading-none font-black tracking-tight text-white">
                    <Counter value={hibernation.days} reducedMotion={reducedMotion}/>
                </p>
                <p className="mt-1 text-base font-bold text-white/80">
                    {HIBERNATION_COPY.days(hibernation.days)}
                </p>
                {from && to ? (
                    <p className="mt-1 text-sm font-medium text-white/60">
                        {HIBERNATION_COPY.range(from, to)}
                    </p>
                ) : null}
            </div>

            <Taunt>{HIBERNATION_COPY.taunt}</Taunt>

            {unansweredStreak && unansweredStreak.count >= 1 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-2.5">
                    <p className="text-sm font-black tracking-[0.18em] text-amber-300 uppercase">
                        {HIBERNATION_COPY.unansweredKicker}
                    </p>
                    <p className="mt-1 text-base font-bold text-white">
                        {HIBERNATION_COPY.unanswered(unansweredStreak.count)}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-white/60">
                        {formatDayMonth(unansweredStreak.from_at, timeZone)} →{' '}
                        {formatDayMonth(unansweredStreak.to_at, timeZone)} ·{' '}
                        <span className="inline-flex items-center gap-1 align-middle">
                            <SquadIcon squadKey={unansweredStreak.squad.icon} size={14}/>
                            {unansweredStreak.squad.name}
                        </span>
                    </p>
                    <p className="mt-1 text-sm font-semibold text-amber-200/90">
                        {HIBERNATION_COPY.unansweredTaunt}
                    </p>
                </div>
            ) : null}
        </StoryBody>
    );
}
