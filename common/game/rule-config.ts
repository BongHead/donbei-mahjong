/** Variant flags for ambiguous rules. See docs/RULES.md §9. */
export interface RuleConfig {
    multipleWinners: 'closestOnly' | 'all';
    allowRobKong: boolean;
    anGangOpensDoor: boolean;
    specialSetOpensDoor: boolean;
    specialSetCountsAsTriplet: boolean;
    singleWaitIncludesEdge: boolean;
    discardPayment: 'discarderOnly' | 'allPay' | 'discarderDouble';
    selfDrawFan: number;
    losersGangsScore: boolean;
    /** null = no cap. */
    maxFan: number | null;
    dealerKeepsOnDraw: boolean;
    /**
     * Who deals after a win: `rotate` = the dealer keeps the deal if they won, otherwise it passes to the next seat (轮庄);
     * `winner` = the winner deals the next hand (谁胡谁坐庄).
     */
    dealerAfterWin: 'rotate' | 'winner';
    /** How the table shows discards: in rows in front of each player, or all thrown together in one heap (乱堆). Display only. */
    discardPile: 'rows' | 'heap';
    handsPerMatch: number;
    /** Players may declare ready and lock their hand (扣牌). Winning after that earns 1 fan. */
    kouPai: boolean;
    /** Players have to declare ready before they can win (报听). */
    requireTing: boolean;
}

export const DEFAULT_RULE_CONFIG: Readonly<RuleConfig> = {
    multipleWinners: 'closestOnly',
    allowRobKong: true,
    anGangOpensDoor: false,
    specialSetOpensDoor: true,
    specialSetCountsAsTriplet: false,
    singleWaitIncludesEdge: true,
    discardPayment: 'discarderOnly',
    selfDrawFan: 0,
    losersGangsScore: false,
    maxFan: null,
    dealerKeepsOnDraw: true,
    dealerAfterWin: 'rotate',
    discardPile: 'rows',
    handsPerMatch: 8,
    kouPai: true,
    requireTing: false,
};
