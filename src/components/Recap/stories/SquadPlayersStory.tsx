/**
 * Story 11 — classement des joueurs de la squad (score annuel).
 * Affichée si `member_count ≥ 2` et `apero_count ≥ 1` (contrat §14.9).
 */

import type {SquadRecap} from '../../../types/recap';
import {SQUAD_COPY} from '../../../lib/recapCopy';
import {Podium, RankRow, StoryBody, type PodiumEntry} from './StoryKit';
import {rankLabel, splitTopThree} from './squadRanking';

interface SquadPlayersStoryProps {
    squad: SquadRecap;
}

export default function SquadPlayersStory({squad}: SquadPlayersStoryProps) {
    const isMe = (entry: {user: {id: string}}) => entry.user.id === squad.me_id;
    const {top, me} = splitTopThree(squad.players, isMe);

    const entries: PodiumEntry[] = top.map((player) => ({
        key: player.user.id,
        rankLabel: rankLabel(squad.players, player),
        username: player.user.username,
        sprites: player.user.avatar_sprites,
        value: SQUAD_COPY.score(player.score),
        caption: SQUAD_COPY.joined(player.joined_count),
        isMe: player.user.id === squad.me_id,
    }));

    return (
        <StoryBody>
            <div>
                <p className="text-5xl" aria-hidden="true">🏆</p>
                <p className="mt-1 text-xl font-black tracking-tight text-white">
                    {SQUAD_COPY.playersTitle}
                </p>
                <p className="mt-0.5 text-sm font-medium text-white/60">
                    {SQUAD_COPY.squadAperos(squad.apero_count)}
                </p>
            </div>

            <Podium entries={entries}/>

            {me ? (
                <RankRow
                    row={{
                        key: me.user.id,
                        rankLabel: rankLabel(squad.players, me),
                        username: me.user.username,
                        sprites: me.user.avatar_sprites,
                        value: SQUAD_COPY.score(me.score),
                        caption: SQUAD_COPY.joined(me.joined_count),
                        isMe: true,
                    }}
                />
            ) : null}
        </StoryBody>
    );
}
