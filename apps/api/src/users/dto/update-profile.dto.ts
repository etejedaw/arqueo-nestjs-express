import { IsNotEmpty, IsString, MaxLength, ValidateIf } from "class-validator";

import { Trim } from "../../common/decorators/trim.decorator";
import { MAX_USER_NAME_LENGTH } from "../users.constants";

export class UpdateProfileDto {
	@Trim()
	@MaxLength(MAX_USER_NAME_LENGTH)
	@IsString()
	@IsNotEmpty()
	@ValidateIf((_object, value) => value !== undefined)
	readonly name?: string;
}
