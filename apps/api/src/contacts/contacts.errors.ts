import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class ContactNotFoundError extends DomainError {
	readonly code = "CONTACT_NOT_FOUND";

	constructor(readonly contactId: string) {
		super("The contact does not exist");
	}
}

export const ContactsErrorsFilter = createErrorsFilter([
	[ContactNotFoundError, HttpStatus.NOT_FOUND]
]);
