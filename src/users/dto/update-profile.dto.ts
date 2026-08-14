import { IsNotEmpty, IsString, MaxLength, ValidateIf } from "class-validator";

import { Trim } from "../../common/decorators/trim.decorator";
import { MAX_USER_NAME_LENGTH } from "../users.constants";

export class UpdateProfileDto {
	@ValidateIf((_object, value) => value !== undefined)
	@Trim()
	@IsString()
	@IsNotEmpty()
	@MaxLength(MAX_USER_NAME_LENGTH)
	readonly name?: string;
}
