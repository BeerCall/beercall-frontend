/**
 * Story 1 — intro : « Ton année BeerCall {année} ».
 * Affichée si `totals.apero_count ≥ 1` (contrat §14.9).
 */

import {AvatarImage} from '../../Avatar/AvatarImage';
import type {PersonalRecap} from '../../../types/recap';
import {INTRO_COPY, partialLabel} from '../../../lib/recapCopy';
import {StoryBody} from './StoryKit';

interface IntroStoryProps {
    personal: PersonalRecap;
}

export default function IntroStory({personal}: IntroStoryProps) {
    const {me, period} = personal;
    const partial = period.is_partial ? partialLabel(period.as_of, period.timezone) : '';

    return (
        <StoryBody>
            <div className="flex justify-center">
                <div className="rounded-full bg-amber-300/20 p-1.5">
                    <AvatarImage
                        sprites={me.avatar_sprites}
                        username={me.username}
                        kind="portrait"
                        sizePx={92}
                        className="rounded-full bg-white/10"
                        eager
                    />
                </div>
            </div>

            <div>
                <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                    {INTRO_COPY.kicker}
                </p>
                <p className="mt-1 text-6xl leading-none font-black tracking-tight text-white">
                    {period.year}
                </p>
                <p className="mt-2 text-lg font-bold text-white">{INTRO_COPY.greeting(me.username)}</p>
                <p className="mt-1 text-sm font-medium text-white/70">
                    {personal.totals.apero_count > 1
                        ? INTRO_COPY.summary(personal.totals.apero_count)
                        : INTRO_COPY.singleApero}
                </p>
            </div>

            {partial ? (
                <p className="mx-auto rounded-full border border-white/15 bg-white/5 px-3 py-1 text-sm font-bold text-white/70">
                    {partial}
                </p>
            ) : (
                <p className="text-sm font-medium text-white/70">{INTRO_COPY.tease}</p>
            )}
        </StoryBody>
    );
}
