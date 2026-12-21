# Dongbei Mahjong — Rules Specification

This is the source of truth for the game engine. Every rule here maps to code in
`server/app/game/engine/`. When a rule changes, update this file first, then the matching
rule module and its tests.

Items marked **[DEFAULT]** are interpretations of ambiguous rules. Each one is a flag in
`RuleConfig` (see [§9](#9-open-questions--rule-flags)) so it can be changed without
touching the engine.

---

## 1. Tiles

136 tiles, 4 copies of each of 34 kinds. No flowers or seasons.

| Group   | Chinese  | Kinds                         | Count |
| ------- | -------- | ----------------------------- | ----- |
| Wan     | 万 (wàn) | 1–9 characters                | 36    |
| Tiao    | 条 (tiáo)| 1–9 bamboo                    | 36    |
| Bing    | 饼 (bǐng)| 1–9 dots                      | 36    |
| Winds   | 风       | East, South, West, North      | 16    |
| Dragons | 箭       | Red (中), Green (发), White (白) | 12  |

- **Terminal/honor tiles ("幺九")**: any 1 or 9 of a suit, every wind and every dragon.
- **Suits** are wan, tiao and bing only. Winds and dragons are not suits.

## 2. Setup

- 4 players, seated East, South, West, North. East is the dealer (庄家) for the first hand.
- Turn order goes East → South → West → North (counter-clockwise around the table).
- The player who plays immediately before you is your **上家** (the player on your left).
- The wall is shuffled with a cryptographically secure RNG. Everyone gets 13 tiles; the
  dealer gets a 14th and starts by discarding.
- Normal draws come from the front of the wall; gang replacement draws come from the back.
- **[DEFAULT]** No dead wall is kept back: the hand is a draw (流局) when the wall is empty.

## 3. Turn flow

On their turn a player has 14 tiles (counting each gang as 3) and must do one of the following:

1. **Discard** a tile.
2. **Hu by self-draw** (自摸), if the hand is a legal win.
3. **An gang** (暗杠, concealed kong): show 4 of a kind from the hand, draw a replacement, then
   act again.
4. **Bu gang** (补杠, added kong): add the 4th tile to their own exposed peng, draw a
   replacement, then act again.
5. **First-turn special set** (see [§6](#6-first-turn-special-sets)).

After a discard, the other players get a **claim window** (see §4). If nobody claims,
the next player draws.

## 4. Claims on a discard

| Claim       | Who can claim                                   | Result                                      |
| ----------- | ----------------------------------------------- | ------------------------------------------- |
| **Hu**      | Anyone whose hand becomes a legal win           | Hand ends                                   |
| **Ming gang** (明杠) | Anyone holding 3 of that kind            | Expose 4, draw replacement, then discard    |
| **Peng** (碰) | Anyone holding 2 of that kind                 | Expose 3, then discard (no draw)            |
| **Chi** (吃) | **Only the next player** (the discarder's 下家) | Expose a sequence, then discard (no draw)   |

- **Priority**: Hu > Gang = Peng > Chi. Gang and peng cannot conflict on the same tile.
- **The chi restriction does not apply to hu.** A player may win on any player's discard,
  even if the winning tile completes a sequence.
- **[DEFAULT]** If several players can hu on the same discard, the one closest in turn order
  after the discarder wins (截胡). Flag: `multipleWinners`.
- Turn order jumps to whoever claims: players between the discarder and the claimer lose
  their turn.
- **[DEFAULT]** Robbing a kong (抢杠胡) is allowed: when a player bu-gangs, others may hu on
  the added tile. Flag: `allowRobKong`.

## 5. Winning (Hu)

### 5.1 Structure

A winning hand is **4 melds + 1 pair**. Melds can be concealed or exposed:

- **Shun** (顺, sequence): 3 consecutive tiles of one suit.
- **Ke** (刻, triplet): 3 of a kind. A peng is an exposed ke.
- **Gang** (杠): 4 of a kind. Counts as one meld.
- **Special set** (§6): counts as one meld.

Seven pairs and thirteen orphans are **not** valid. (They are also impossible here, since
the open-door rule needs an exposed meld.)

### 5.2 Required conditions — all must be met

| # | Condition | Precise check |
|---|-----------|---------------|
| R1 | **At least one triplet** | At least one ke, peng or gang (ming, an or bu) in the chosen decomposition. **[DEFAULT]** Concealed triplets count. The special sets in §6 do **not** count. Flag: `specialSetCountsAsTriplet`. |
| R2 | **All three suits** | The full hand (concealed + exposed) contains at least one wan, one tiao and one bing. |
| R3 | **A terminal or honor** | The full hand contains at least one 1, 9, wind or dragon, anywhere (pair, meld or special set). |
| R4 | **Open door** (开门) | The player has at least one chi, peng or ming/bu gang **made before the winning tile**. **[DEFAULT]** An an gang does **not** open the door (flag `anGangOpensDoor`). **[DEFAULT]** A special set **does** open the door (flag `specialSetOpensDoor`). The claimed winning discard does not count. |

If a hand can be split into melds more than one way (e.g. `111222333` is three triplets
*or* three sequences), the engine tries every split and keeps the **highest-scoring one
that meets R1–R4**.

## 6. First-turn special sets

During **their own first turn only**, before their first discard and before making any
claim, a player holding either set below may lay it face up:

- **San yuan** (三元): Red + Green + White dragons. That is 3 tiles, so 1 meld slot and no
  replacement draw.
- **Si xi** (四喜): East + South + West + North. That is 4 tiles, so 1 meld slot and **1
  replacement draw** (the same as a gang).

A player holding both sets may lay both. Laying a set is optional; the server offers it
as an action and the player chooses.

### 6.1 Kou pai (扣牌)

When a discard would leave a player **one tile away from a legal win** (上听), they may kou pai
as they throw it. Kou pai is optional.

- The hand is locked. The player can no longer chi, peng, gang or choose a discard: each turn
  they either win or throw the tile they just drew. The game throws it for them about a second
  after the draw, unless it wins; then the choice is theirs.
- A win after kou pai earns **1 extra fan**.
- Everyone can see who did it, but not their tiles.
- "One tile away" uses the full win conditions (§5.2), so a closed hand can't kou pai.
- Flag: `kouPai`. With `requireTing`, players *must* do this before they can win.

## 7. Scoring

### 7.1 Formula

```
points = 2 × 2^fan
```

- The base is 2. Each fan doubles it: 0 fan = 2, 1 fan = 4, 3 fan = 16.
- The required conditions R1–R4 give **no** fan. They only make the hand legal.
- **[DEFAULT]** There is no cap. Flag: `maxFan` (null = no cap).

### 7.2 Fan list

| Fan source | Fan | Notes |
|------------|-----|-------|
| Each ming gang / bu gang in the winner's hand | 1 each | |
| Each an gang in the winner's hand | 2 each | |
| Each first-turn special set (§6) | 1 each | **[DEFAULT]** Both sets = 2 fan. |
| Kou pai (扣牌, §6.1) | 1 | The winner had locked their hand. |
| Single-tile wait (单吊 / 夹 / 边) | 1 | **[DEFAULT]** The hand before the winning tile had **exactly one tile kind** that would make a legal win. This covers 单吊 (pair wait), 夹 (middle wait) and 边 (edge wait, e.g. 1-2 waiting on 3). Flag: `singleWaitIncludesEdge`. |
| Peng peng hu (碰碰胡) | 3 | Every meld is a ke, peng or gang (no shun). Special sets don't break it. |
| Dealer involved | +1 | Applies per payment, when the dealer is either the winner or the payer. |

Fan from different sources add up. Only the **winner's** hand is scored.
**[DEFAULT]** Losers' gangs pay nothing. Flag: `losersGangsScore`.

### 7.3 Who pays

- **Self-draw**: each of the 3 other players pays `points`. The dealer +1 is added on the
  dealer's own payment only, or on all three payments if the dealer is the winner.
- **Win on a discard**: **[DEFAULT]** only the discarder pays. Flag: `discardPayment`
  (`discarderOnly` | `allPay` | `discarderDouble`).
- Robbing a kong counts as a win on a discard, and the player who made the kong pays.
- **[DEFAULT]** Self-draw adds no fan. Flag: `selfDrawFan`.

### 7.4 Example

Players: East (dealer), South, West, North. South wins on West's discard with one an gang
and peng peng hu.

- Fan = 2 (an gang) + 3 (peng peng hu) = 5. Dealer not involved.
- West pays `2 × 2^5 = 64`.

If East had discarded the winning tile instead: fan = 5 + 1 = 6, and East pays
`2 × 2^6 = 128`.

## 8. Hands, matches, dealer

- A **match** is a fixed number of hands that the lobby host chooses (**[DEFAULT]** 8). It ends
  early if a player runs out of points ([§8.1](#81-points)).
  Scores carry over from hand to hand, and the highest total wins the match.
- **Dealer rotation [DEFAULT]** (轮庄): the dealer keeps the deal after winning or after a draw.
  Otherwise the deal moves to the next player in turn order. Flag: `dealerKeepsOnDraw`.
- **The winner deals** (谁胡谁坐庄): the host can choose instead that whoever wins deals the next
  hand. If several players win on one discard, the dealer keeps the deal if they are one of them;
  otherwise the winner closest in turn order deals. Draws follow `dealerKeepsOnDraw` either way.
  Flag: `dealerAfterWin` (`rotate` or `winner`).
- A draw (empty wall): nobody scores.
- When a hand ends, by a win or a draw, every player's hand is shown face up on the result screen, an gang included.

### 8.1 Points

Points are play money that only exists inside a lobby.

- Every player starts with the lobby's **starting points** (**[DEFAULT]** 1000). The host can
  change the amount in the lobby settings.
- After each hand, the payments from [§7](#7-scoring) move between the players: what one
  player pays, another receives. No points are created or lost.
- Points **carry over from match to match** for as long as the lobby exists. They disappear
  when the lobby closes (when the last person leaves). A new lobby always starts from its own starting points.
- A player who leaves and rejoins the same lobby keeps their points. Someone who joins later
  starts with the starting points.
- Bots have points like everyone else. When a bot plays for someone who is away, it wins and
  loses that player's points.
- If the host changes the starting points between matches, everyone goes back to the new amount.
- **Running out ends the match.** A player who owes more than they have pays everything they
  have left, and the match ends after that hand, even if more hands were planned. If they owe
  several winners (一炮多响), the winner closest in turn order is paid first. Points won in the
  same hand can't be used to pay. Points never go below 0.
- After a match that ended this way, everyone goes back to the starting points for the next one.

## 9. Open questions & rule flags

These are the defaults the engine starts with. Answer or change any of them and the
flag gets updated. The **Status** column says whether the engine uses the flag.

| Flag | Default | Status | Question |
|------|---------|--------|----------|
| `multipleWinners` | `closestOnly` | ✅ used | Several players can hu on one discard: does only the closest one win (截胡), or do all of them win (一炮多响)? |
| `allowRobKong` | `true` | ✅ used | Is robbing a kong (抢杠胡) allowed? |
| `anGangOpensDoor` | `false` | ✅ used | Does an an gang (hidden kong) open the door? |
| `specialSetOpensDoor` | `true` | ✅ used | Does a first-turn dragon/wind set open the door? |
| `specialSetCountsAsTriplet` | `false` | ✅ used | Does a first-turn special set count as the required triplet? |
| `singleWaitIncludesEdge` | `true` | ✅ used | Does an edge wait (边张, 1-2 waiting on 3) count as a single-tile wait? |
| `discardPayment` | `discarderOnly` | ✅ used | Win on a discard: does only the discarder pay, do all three pay, or does the discarder pay double? |
| `selfDrawFan` | `0` | ✅ used | Does self-draw (自摸) add fan? |
| `losersGangsScore` | `false` | needs a rule definition | Do gangs made by players who didn't win earn or cost anything? |
| `maxFan` | `null` | ✅ used | Is there a fan or point cap (封顶)? |
| `dealerKeepsOnDraw` | `true` | ✅ used | Does the dealer keep the deal after a draw? |
| `discardPile` | `rows` | ✅ display only | Are discards laid in rows in front of each player, or thrown together in one messy heap (乱堆)? The turn log still records who threw what. |
| `dealerAfterWin` | `rotate` | ✅ used | After a win, does the deal stay with a winning dealer or pass to the next player (轮庄), or does the winner deal (谁胡谁坐庄)? |
| `handsPerMatch` | `8` | ✅ lobby setting | How long is a match: a fixed number of hands, or full wind rounds (圈)? |
| `startingPoints` | `1000` | ✅ lobby setting | How many points does each player start with in a lobby? |
| `kouPai` | `true` | ✅ used | Can a player lock their hand one tile from a win (扣牌) for 1 extra fan? |
| `requireTing` | `false` | ✅ used | Must a player lock their hand (报听) before they can win? The extra fan still needs `kouPai`. |
| `baoPai` | `false` | not planned yet | Use treasure tiles (宝牌 / 摸宝), as in Harbin-style rules? |
| `hongZhongWild` | `false` | not planned yet | Use Red Dragon special rules (红中满天飞)? |
| `gangShangKaiHua`, `haiDiLaoYue` | `0` | not planned yet | Bonus fan for winning on a gang replacement tile, or on the last tile of the wall? |
