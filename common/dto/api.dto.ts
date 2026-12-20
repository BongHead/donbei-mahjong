import type { HandResult, MatchPlayerSummary, MatchSummary } from '../game/scoring.js';
import type { FriendEntry, FriendRequest } from '../social/friends.js';

export interface FriendRequestsResponse {
    incoming: FriendRequest[];
    outgoing: FriendRequest[];
}

export interface SendFriendRequestBody {
    username: string;
}

export interface FriendsResponse {
    friends: FriendEntry[];
}

export interface CurrentGameResponse {
    gameId: string | null;
}

export interface MatchHistoryEntry extends Omit<MatchSummary, 'players'> {
    players: MatchPlayerSummary[];
    hands: HandResult[];
}
