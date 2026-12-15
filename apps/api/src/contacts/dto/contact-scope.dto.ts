import { IsIn, IsOptional } from "class-validator";

import type { ContactScope } from "../types/contact-scope.type";
import { CONTACT_SCOPES } from "../types/contact-scope.type";

export class ContactScopeDto {
	@IsIn(CONTACT_SCOPES) @IsOptional() readonly scope?: ContactScope;
}
