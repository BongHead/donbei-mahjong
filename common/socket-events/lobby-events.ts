export enum LobbyEvents {
    Create = 'lobby:create',
    Join = 'lobby:join',
    Leave = 'lobby:leave',
    Ready = 'lobby:ready',
    Kick = 'lobby:kick',
    Invite = 'lobby:invite',
    Start = 'lobby:start',
    /** Host only: change the settings (payload: LobbySettingsInput). */
    UpdateSettings = 'lobby:updateSettings',
    /** Host only: fills an empty seat with a bot. Remove it with `Kick`. */
    AddBot = 'lobby:addBot',
    /** Start/stop receiving ListChanged (the lobby browser page). */
    WatchList = 'lobby:watchList',
    UnwatchList = 'lobby:unwatchList',
    State = 'lobby:state',
    /** The set of visible lobbies changed. Refetch GET /lobbies. */
    ListChanged = 'lobby:listChanged',
    Invited = 'lobby:invited',
    Kicked = 'lobby:kicked',
    Closed = 'lobby:closed',
}
