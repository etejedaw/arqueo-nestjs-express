export const SERIES_KINDS = ["recurring", "installment"] as const;
export type SeriesKind = (typeof SERIES_KINDS)[number];
