/**
 * Story 4 — meilleurs potes : podium top 3 avec avatars portrait.
 * Affichée si `best_friends` n'est pas vide (contrat §14.9).
 */

import type {RecapFriend} from '../../../types/recap';
import {BEST_FRIENDS_COPY, formatRankLabel} from '../../../lib/recapCopy';
import {Podium, StoryBody, type PodiumEntry} from './StoryKit';

interface BestFriendsStoryProps {
    friends: RecapFriend[];
}

export default function BestFriendsStory({friends}: BestFriendsStoryProps) {
    const top = friends.slice(0, 3);
    if (top.length === 0) return null;

    const entries: PodiumEntry[] = top.map((friend) => {
        const tied = top.filter((item) => item.rank === friend.rank).length > 1;
        return {
            key: friend.user.id,
            rankLabel: formatRankLabel(friend.rank, tied),
            username: friend.user.username,
            sprites: friend.user.avatar_sprites,
            value: friend.shared_count,
            caption: BEST_FRIENDS_COPY.shared(friend.shared_count),
        };
    });

    return (
        <StoryBody>
            <div>
                <p className="text-5xl" aria-hidden="true">🤝</p>
                <p className="mt-2 text-2xl font-black tracking-tight text-white">
                    {BEST_FRIENDS_COPY.title(top.length)}
                </p>
                <p className="mt-1 text-sm font-medium text-white/70">
                    {BEST_FRIENDS_COPY.subtitle}
                </p>
            </div>
            <Podium entries={entries}/>
        </StoryBody>
    );
}
