import {
	IsBoolean,
	IsEmail,
	IsNotEmpty,
	IsString,
	MaxLength
} from "class-validator";

import { ToLowerCase } from "../../common/decorators/to-lower-case.decorator";
import { Trim } from "../../common/decorators/trim.decorator";
import { MAX_USER_NAME_LENGTH } from "../admin.constants";

export class CreateUserDto {
	@Trim()
	@MaxLength(MAX_USER_NAME_LENGTH)
	@IsString()
	@IsNotEmpty()
	readonly name: string;

	@Trim() @ToLowerCase() @IsEmail() readonly email: string;
	@IsBoolean() readonly isAdmin: boolean;
}
