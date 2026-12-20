import { TileLabelPipe } from '@app/shared/pipes/tile-label.pipe';

describe('TileLabelPipe', () => {
    const pipe = new TileLabelPipe();

    it('labels suited tiles', () => {
        expect(pipe.transform(0)).toBe('1 Characters');
        expect(pipe.transform(11)).toBe('3 Bamboo');
        expect(pipe.transform(26, 'zh')).toBe('9饼');
    });

    it('labels honor tiles', () => {
        expect(pipe.transform(27)).toBe('East');
        expect(pipe.transform(31, 'zh')).toBe('中');
        expect(pipe.transform(33)).toBe('White');
    });

    it('falls back for unknown kinds', () => {
        expect(pipe.transform(99)).toBe('?');
    });
});
