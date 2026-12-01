import { Expose } from "class-transformer";

export class InstallmentResponse {
	@Expose() readonly number: number;
	@Expose() readonly total: number;
}
