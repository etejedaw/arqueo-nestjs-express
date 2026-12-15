import { IsNotEmpty, IsString, Matches, MaxLength } from "class-validator";

import { Trim } from "../../common/decorators/trim.decorator";

export class CreateContactDto {
	@Trim()
	@Matches(/[\p{L}\p{N}]/u)
	@MaxLength(80)
	@IsString()
	@IsNotEmpty()
	readonly name: string;
}
