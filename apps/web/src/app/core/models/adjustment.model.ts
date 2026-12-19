export interface Adjustment {
	id: string;
	contactId: string;
	description: string;
	amount: number;
	sortOrder: number;
	createdAt: string;
	updatedAt: string;
}

export interface CreateAdjustmentBody {
	contactId: string;
	description: string;
	amount: number;
	sortOrder?: number;
}

export type UpdateAdjustmentBody = Partial<
	Pick<Adjustment, "description" | "amount" | "sortOrder">
>;
