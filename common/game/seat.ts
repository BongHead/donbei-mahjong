/** Seat index around the table. Turn order is 0 → 1 → 2 → 3 (East → South → West → North). */
export type Seat = 0 | 1 | 2 | 3;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];
export const SEAT_COUNT = 4;

/** One value per seat, indexed by Seat. */
export type PerSeat<T> = [T, T, T, T];

export const SEAT_WINDS = ['East', 'South', 'West', 'North'] as const;
