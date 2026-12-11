const METERS_PER_MILE = 1609.344

export const milesToMeters = (miles: number) => Math.round(miles * METERS_PER_MILE)

/** "0.5 mi", "1 mi", "2.5 mi" */
export const formatMiles = (miles: number) => `${Number(miles.toFixed(2))} mi`
