import { Expose } from "class-transformer";

export class AdjustmentResponse {
	@Expose() readonly id: string;
	@Expose() readonly contactId: string;
	@Expose() readonly description: string;
	@Expose() readonly amount: number;
	@Expose() readonly sortOrder: number;
	@Expose() readonly createdAt: Date;
	@Expose() readonly updatedAt: Date;
}
