import { Expose } from "class-transformer";

export class SummaryContactResponse {
	@Expose() readonly id: string;
	@Expose() readonly name: string;
	@Expose() readonly deletedAt: Date | null;
}
