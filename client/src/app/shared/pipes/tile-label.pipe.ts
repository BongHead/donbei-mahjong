import { Pipe, PipeTransform } from '@angular/core';
import { TileKind } from '@common/tiles/tile';
import { TILE_LABELS } from '@common/tiles/tile-consts';

/** Turns a tile kind into its display label: `{{ kind | tileLabel }}` → "3 Bamboo", `{{ kind | tileLabel: 'zh' }}` → "3条". */
@Pipe({ name: 'tileLabel' })
export class TileLabelPipe implements PipeTransform {
    transform(kind: TileKind, language: 'en' | 'zh' = 'en'): string {
        return TILE_LABELS[kind]?.[language] ?? '?';
    }
}
