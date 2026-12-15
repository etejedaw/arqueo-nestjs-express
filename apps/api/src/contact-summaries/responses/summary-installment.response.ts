import { Expose } from "class-transformer";

export class SummaryInstallmentResponse {
	@Expose() readonly number: number;
	@Expose() readonly total: number;
}
