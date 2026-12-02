import { describe, expect, it } from '@jest/globals';
import { visibleLabelIds, type LabelLayoutSpot, type LabelLayoutViewport } from '../mapLabelLayout';

// 1000pt across 0.01° makes 1pt = 0.00001° in both directions
const viewport: LabelLayoutViewport = {
    latitude: 0,
    longitude: 0,
    longitudeDelta: 0.01,
    width: 1000,
};
const options = { circleSize: 20, labelGap: 2, overlapTolerance: 3, maxLongitudeDelta: 0.05 };
const POINT = 0.00001;

function spot(id: number, x: number, y: number, labelWidth = 60, labelHeight = 18): LabelLayoutSpot {
    return { id, longitude: x * POINT, latitude: -y * POINT, labelWidth, labelHeight };
}

describe('visibleLabelIds', () => {
    it('shows every label when spots are far apart', () => {
        const spots = [spot(1, 0, 0), spot(2, 200, 0), spot(3, 0, 200)];
        expect(visibleLabelIds(spots, viewport, options)).toEqual(new Set([1, 2, 3]));
    });

    it('hides the later label when two labels overlap', () => {
        const spots = [spot(1, 0, 0), spot(2, 30, 5)];
        expect(visibleLabelIds(spots, viewport, options)).toEqual(new Set([1]));
    });

    it('lets earlier spots win', () => {
        const spots = [spot(2, 30, 5), spot(1, 0, 0)];
        expect(visibleLabelIds(spots, viewport, options)).toEqual(new Set([2]));
    });

    it('allows overlap within the tolerance', () => {
        // Label 1 spans x -30..30, label 2 spans x 28..88: a 2pt overlap
        const spots = [spot(1, 0, 0), spot(2, 58, 0)];
        expect(visibleLabelIds(spots, viewport, options)).toEqual(new Set([1, 2]));
    });

    it('hides a label that would cover another spot\'s circle', () => {
        // Spot 2's circle sits right under spot 1, where spot 1's label would go
        const spots = [spot(1, 0, 0), spot(2, 0, 30)];
        const visible = visibleLabelIds(spots, viewport, options);
        expect(visible.has(1)).toBe(false);
        expect(visible.has(2)).toBe(true);
    });

    it('ignores the spot\'s own circle', () => {
        expect(visibleLabelIds([spot(1, 0, 0)], viewport, options)).toEqual(new Set([1]));
    });

    it('hides every label when zoomed out past the limit', () => {
        const spots = [spot(1, 0, 0), spot(2, 200, 0)];
        expect(visibleLabelIds(spots, { ...viewport, longitudeDelta: 0.1 }, options)).toEqual(new Set());
    });

    it('hides every label before the map has a size', () => {
        expect(visibleLabelIds([spot(1, 0, 0)], { ...viewport, width: 0 }, options)).toEqual(new Set());
    });
});
