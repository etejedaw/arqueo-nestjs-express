import { Expose } from "class-transformer";

export class SummaryLineItemResponse {
	@Expose() readonly id: string;
	@Expose() readonly description: string;
	@Expose() readonly date: string;
	@Expose() readonly amount: number;
}
