/**
 * Story 3 — premier et dernier apéro de l'année.
 * Affichée si `first_apero ≠ null` ; une seule carte si `apero_count = 1`.
 */

import type {PersonalRecap, RecapAperoMoment} from '../../../types/recap';
import {FIRST_LAST_COPY, formatDayMonth} from '../../../lib/recapCopy';
import SquadIcon from '../../UI/SquadIcon';
import {StoryBody} from './StoryKit';

interface FirstLastStoryProps {
    personal: PersonalRecap;
}

function MomentBlock({
    moment,
    kicker,
    timeZone,
    taunt,
}: {
    moment: RecapAperoMoment;
    kicker: string;
    timeZone: string;
    taunt: string;
}) {
    return (
        <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-3 text-left">
            <p className="text-sm font-black tracking-wide text-amber-300 uppercase">{kicker}</p>
            <p className="mt-1 text-3xl leading-none font-black tracking-tight text-white">
                {formatDayMonth(moment.started_at, timeZone)}
            </p>
            <p className="mt-2 truncate text-base font-bold text-white">
                {moment.place_name ?? FIRST_LAST_COPY.noPlace}
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-sm font-medium text-white/60">
                <SquadIcon squadKey={moment.squad.icon} size={14}/>
                {moment.squad.name}
            </p>
            <p className="mt-1 text-sm font-semibold text-amber-200/90">{taunt}</p>
        </div>
    );
}

export default function FirstLastStory({personal}: FirstLastStoryProps) {
    const {first_apero: first, last_apero: last, totals, period} = personal;
    if (!first) return null;

    const showLast = totals.apero_count > 1 && last !== null;

    return (
        <StoryBody>
            <div className="text-5xl" aria-hidden="true">🗓️</div>

            <MomentBlock
                moment={first}
                kicker={FIRST_LAST_COPY.first}
                timeZone={period.timezone}
                taunt={FIRST_LAST_COPY.firstTaunt}
            />

            {showLast && last ? (
                <MomentBlock
                    moment={last}
                    kicker={FIRST_LAST_COPY.last}
                    timeZone={period.timezone}
                    taunt={FIRST_LAST_COPY.lastTaunt}
                />
            ) : (
                <p className="text-sm font-medium text-white/70">{FIRST_LAST_COPY.single}</p>
            )}
        </StoryBody>
    );
}
