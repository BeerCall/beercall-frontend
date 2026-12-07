/**
 * Story 12 — la piscine de la squad (nombre de refus, ratio en sous-titre).
 * Affichée comme les classements ; « personne » si le maximum vaut 0.
 */

import type {SquadRecap} from '../../../types/recap';
import {SQUAD_COPY, formatRatio} from '../../../lib/recapCopy';
import {Podium, RankRow, StoryBody, Taunt, type PodiumEntry} from './StoryKit';
import {rankLabel, splitTopThree} from './squadRanking';

interface SquadPiscineStoryProps {
    squad: SquadRecap;
}

export default function SquadPiscineStory({squad}: SquadPiscineStoryProps) {
    const maxDeclined = squad.piscine.reduce(
        (max, entry) => Math.max(max, entry.declined_count),
        0,
    );

    if (maxDeclined === 0) {
        return (
            <StoryBody>
                <div className="text-5xl" aria-hidden="true">🏊</div>
                <p className="text-sm font-black tracking-[0.22em] text-amber-300 uppercase">
                    {SQUAD_COPY.piscineTitle}
                </p>
                <p className="text-2xl font-black tracking-tight text-white">
                    {SQUAD_COPY.emptyTitle}
                </p>
                <Taunt>{SQUAD_COPY.piscineEmpty}</Taunt>
            </StoryBody>
        );
    }

    // Les membres à 0 refus ne montent pas sur le podium ; leur rang reste
    // celui fourni par l'API (aucun retri).
    const swimmers = squad.piscine.filter((entry) => entry.declined_count > 0);
    const isMe = (entry: {user: {id: string}}) => entry.user.id === squad.me_id;
    const {top, me} = splitTopThree(swimmers, isMe, squad.piscine);

    const entries: PodiumEntry[] = top.map((entry) => ({
        key: entry.user.id,
        rankLabel: rankLabel(squad.piscine, entry),
        username: entry.user.username,
        sprites: entry.user.avatar_sprites,
        value: entry.declined_count,
        caption: SQUAD_COPY.ratio(formatRatio(entry.ratio)),
        isMe: entry.user.id === squad.me_id,
    }));

    return (
        <StoryBody>
            <div>
                <p className="text-5xl" aria-hidden="true">🏊</p>
                <p className="mt-1 text-xl font-black tracking-tight text-white">
                    {SQUAD_COPY.piscineTitle}
                </p>
                <p className="mt-0.5 text-sm font-medium text-white/60">
                    {SQUAD_COPY.piscineSubtitle}
                </p>
            </div>

            <Podium entries={entries}/>

            {me ? (
                <RankRow
                    row={{
                        key: me.user.id,
                        rankLabel: rankLabel(squad.piscine, me),
                        username: me.user.username,
                        sprites: me.user.avatar_sprites,
                        value: SQUAD_COPY.declined(me.declined_count),
                        caption: SQUAD_COPY.ratio(formatRatio(me.ratio)),
                        isMe: true,
                    }}
                />
            ) : null}

            <Taunt>{SQUAD_COPY.piscineTaunt}</Taunt>
        </StoryBody>
    );
}
