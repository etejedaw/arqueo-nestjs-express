import { IsInt, Max, Min } from "class-validator";

export class CreateMonthDto {
	@Max(2100)
	@Min(2000)
	@IsInt()
	year: number;

	@Max(12)
	@Min(1)
	@IsInt()
	month: number;
}
