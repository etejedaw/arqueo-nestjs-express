import { Expose } from "class-transformer";

export class ContactResponse {
	@Expose() readonly id: string;
	@Expose() readonly name: string;
	@Expose() readonly createdAt: Date;
	@Expose() readonly updatedAt: Date;
	@Expose() readonly deletedAt: Date | null;
}
