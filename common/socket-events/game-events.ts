export enum GameSocketEvents {
    Started = 'game:started',
    Action = 'game:action',
    Resync = 'game:resync',
    /** The player left the table page. A bot plays for them until their next `Resync`. */
    Away = 'game:away',
    /** "Next hand" on the hand-over screen. */
    Ready = 'game:ready',
    View = 'game:view',
}
