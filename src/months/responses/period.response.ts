import { Expose } from "class-transformer";

export class PeriodResponse {
	@Expose() readonly id: string;
	@Expose() readonly year: number;
	@Expose() readonly month: number;
}
