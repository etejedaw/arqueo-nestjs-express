export const CONTACT_SCOPES = ["active", "all"] as const;
export type ContactScope = (typeof CONTACT_SCOPES)[number];
