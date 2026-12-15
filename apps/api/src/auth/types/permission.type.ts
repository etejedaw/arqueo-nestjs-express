export type Resource =
	| "profile"
	| "users"
	| "periods"
	| "sections"
	| "transactions"
	| "contacts"
	| "adjustments";
export type Action = "create" | "read" | "update" | "delete" | "manage";
export type Permission = `${Resource}:${Action}`;
