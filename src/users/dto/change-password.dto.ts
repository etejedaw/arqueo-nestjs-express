import { IsString } from "class-validator";

import { PasswordPolicy } from "../../common/decorators/password-policy.decorator";

export class ChangePasswordDto {
	@IsString() @PasswordPolicy() readonly password: string;
}
