import { Expose } from "class-transformer";

export class YearMonthResponse {
	@Expose() readonly year: number;
	@Expose() readonly month: number;
}
