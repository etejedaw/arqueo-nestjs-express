import { Expose } from "class-transformer";

export class SummaryAdjustmentResponse {
	@Expose() readonly id: string;
	@Expose() readonly description: string;
	@Expose() readonly amount: number;
	@Expose() readonly sortOrder: number;
}
