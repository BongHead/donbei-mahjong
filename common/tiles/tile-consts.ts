import { type TileKind, TILE_KIND_COUNT } from './tile.js';

const SUIT_LABELS = [
    { en: 'Characters', zh: '万' },
    { en: 'Bamboo', zh: '条' },
    { en: 'Dots', zh: '饼' },
] as const;
const HONOR_LABELS = [
    { en: 'East', zh: '东' },
    { en: 'South', zh: '南' },
    { en: 'West', zh: '西' },
    { en: 'North', zh: '北' },
    { en: 'Red', zh: '中' },
    { en: 'Green', zh: '发' },
    { en: 'White', zh: '白' },
] as const;

export interface TileLabel {
    en: string;
    zh: string;
    /** Asset name in client/public/tiles, e.g. `wan-1`, `wind-east`, `dragon-red`. */
    asset: string;
}

/** Display labels for each tile kind, indexed by TileKind. */
export const TILE_LABELS: readonly TileLabel[] = Array.from({ length: TILE_KIND_COUNT }, (_, kind: TileKind): TileLabel => {
    if (kind < 27) {
        const suit = Math.floor(kind / 9);
        const rank = (kind % 9) + 1;
        return {
            en: `${rank} ${SUIT_LABELS[suit].en}`,
            zh: `${rank}${SUIT_LABELS[suit].zh}`,
            asset: `${['wan', 'tiao', 'bing'][suit]}-${rank}`,
        };
    }
    const honor = HONOR_LABELS[kind - 27];
    return { en: honor.en, zh: honor.zh, asset: `${kind < 31 ? 'wind' : 'dragon'}-${honor.en.toLowerCase()}` };
});
