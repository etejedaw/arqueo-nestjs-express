export interface Contact {
	id: string;
	name: string;
	createdAt: string;
	updatedAt: string;
	deletedAt: string | null;
}

export type ContactScope = "active" | "all";

export interface CreateContactBody {
	name: string;
}

export type UpdateContactBody = Partial<CreateContactBody>;
