export enum PresenceEvents {
    /** A friend came online, went offline, joined a lobby or a game. */
    FriendUpdate = 'presence:friendUpdate',
    /** Someone sent you a friend request. */
    FriendRequest = 'friends:request',
    /** Your friend list or requests changed (accepted, declined, removed). Refetch them. */
    FriendsChanged = 'friends:changed',
}
