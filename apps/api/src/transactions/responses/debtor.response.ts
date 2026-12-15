import { Expose } from "class-transformer";

export class DebtorResponse {
	@Expose() readonly contactId: string;
	@Expose() readonly amount: number;
	@Expose() readonly sectionId: string | null;
}
