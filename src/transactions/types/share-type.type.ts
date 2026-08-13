export const SHARE_TYPES = ["percent", "fixed"] as const;
export type ShareType = (typeof SHARE_TYPES)[number];
