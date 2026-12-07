/**
 * Story 13 — capsules dépensées en boutique, au prix actuel.
 * Affichée si `member_count ≥ 2` et (`apero_count ≥ 1` ou un montant > 0) ;
 * « personne » si le maximum vaut 0.
 */

import type {SquadRecap} from '../../../types/recap';
import {SQUAD_COPY} from '../../../lib/recapCopy';
import {Podium, RankRow, StoryBody, Taunt, type PodiumEntry} from './StoryKit';
import {rankLabel, splitTopThree} from './squadRanking';

interface SquadSpendersStoryProps {
    squad: SquadRecap;
}

export default function SquadSpendersStory({squad}: SquadSpendersStoryProps) {
    const maxCapsules = squad.spenders.reduce((max, entry) => Math.max(max, entry.capsules), 0);

    if (maxCapsules === 0) {
        return (
            <StoryBody>
                <div className="text-5xl" aria-hidden="true">💸</div>
                <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                    {SQUAD_COPY.spendersTitle}
                </p>
                <p className="text-2xl font-black tracking-tight text-white">
                    {SQUAD_COPY.emptyTitle}
                </p>
                <p className="text-sm font-medium text-white/60">
                    {SQUAD_COPY.spendersSubtitle}
                </p>
                <Taunt>{SQUAD_COPY.spendersEmpty}</Taunt>
            </StoryBody>
        );
    }

    const spenders = squad.spenders.filter((entry) => entry.capsules > 0);
    const isMe = (entry: {user: {id: string}}) => entry.user.id === squad.me_id;
    const {top, me} = splitTopThree(spenders, isMe, squad.spenders);

    const entries: PodiumEntry[] = top.map((entry) => ({
        key: entry.user.id,
        rankLabel: rankLabel(squad.spenders, entry),
        username: entry.user.username,
        sprites: entry.user.avatar_sprites,
        value: entry.capsules,
        caption: SQUAD_COPY.items(entry.item_count),
        isMe: entry.user.id === squad.me_id,
    }));

    return (
        <StoryBody>
            <div>
                <p className="text-5xl" aria-hidden="true">💸</p>
                <p className="mt-1 text-xl font-black tracking-tight text-white">
                    {SQUAD_COPY.spendersTitle}
                </p>
                <p className="mt-0.5 text-sm font-medium text-white/60">
                    {SQUAD_COPY.spendersSubtitle}
                </p>
            </div>

            <Podium entries={entries}/>

            {me ? (
                <RankRow
                    row={{
                        key: me.user.id,
                        rankLabel: rankLabel(squad.spenders, me),
                        username: me.user.username,
                        sprites: me.user.avatar_sprites,
                        value: SQUAD_COPY.capsules(me.capsules),
                        caption: SQUAD_COPY.items(me.item_count),
                        isMe: true,
                    }}
                />
            ) : null}

            <Taunt>{SQUAD_COPY.spendersTaunt}</Taunt>
        </StoryBody>
    );
}
