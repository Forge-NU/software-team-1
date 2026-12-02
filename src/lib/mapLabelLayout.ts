export interface LabelLayoutSpot {
    id: number;
    latitude: number;
    longitude: number;
    /** Size of the label box under the circle, in points */
    labelWidth: number;
    labelHeight: number;
}

export interface LabelLayoutViewport {
    latitude: number;
    longitude: number;
    longitudeDelta: number;
    /** Width of the map view, in points */
    width: number;
}

export interface LabelLayoutOptions {
    circleSize: number;
    /** Space between the circle and the top of its label box */
    labelGap: number;
    /** How far boxes may overlap on each side before a label is hidden */
    overlapTolerance: number;
    /** Hide every label when the map shows more longitude than this */
    maxLongitudeDelta: number;
}

interface Rect {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

function overlaps(a: Rect, b: Rect, tolerance: number) {
    return a.left + tolerance < b.right
        && b.left + tolerance < a.right
        && a.top + tolerance < b.bottom
        && b.top + tolerance < a.bottom;
}

/**
 * Picks which spot labels to show so they don't pile on top of each other or other spots' circles.
 * Spots earlier in the list win, so pass them in priority order.
 */
export function visibleLabelIds(
    spots: LabelLayoutSpot[],
    viewport: LabelLayoutViewport,
    options: LabelLayoutOptions,
): Set<number> {
    const visible = new Set<number>();
    if (viewport.longitudeDelta > options.maxLongitudeDelta || viewport.width <= 0) {
        return visible;
    }

    // Map padding skews latitudeDelta, so vertical scale comes from Mercator's 1 / cos(latitude) stretch instead.
    // Treating that as constant is close enough at the zoom levels labels show, and only relative positions matter
    const pointsPerLongitude = viewport.width / viewport.longitudeDelta;
    const pointsPerLatitude = pointsPerLongitude / Math.cos((viewport.latitude * Math.PI) / 180);
    const radius = options.circleSize / 2;

    const centers = spots.map((spot) => ({
        x: (spot.longitude - viewport.longitude) * pointsPerLongitude,
        y: (viewport.latitude - spot.latitude) * pointsPerLatitude,
    }));
    const circles: Rect[] = centers.map(({ x, y }) => ({
        left: x - radius,
        top: y - radius,
        right: x + radius,
        bottom: y + radius,
    }));

    const placed: Rect[] = [];
    spots.forEach((spot, index) => {
        const { x, y } = centers[index];
        const label: Rect = {
            left: x - spot.labelWidth / 2,
            right: x + spot.labelWidth / 2,
            top: y + radius + options.labelGap,
            bottom: y + radius + options.labelGap + spot.labelHeight,
        };

        const blocked = placed.some((rect) => overlaps(label, rect, options.overlapTolerance))
            || circles.some((circle, i) => i !== index && overlaps(label, circle, options.overlapTolerance));
        if (blocked) return;

        placed.push(label);
        visible.add(spot.id);
    });
    return visible;
}
