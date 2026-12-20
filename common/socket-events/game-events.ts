export enum GameSocketEvents {
    Started = 'game:started',
    Action = 'game:action',
    Resync = 'game:resync',
    /** "Next hand" on the hand-over screen. */
    Ready = 'game:ready',
    View = 'game:view',
}
