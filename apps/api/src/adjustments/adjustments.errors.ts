import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";

export class AdjustmentNotFoundError extends DomainError {
	readonly code = "ADJUSTMENT_NOT_FOUND";

	constructor(readonly adjustmentId: string) {
		super("The adjustment does not exist");
	}
}

export const AdjustmentsErrorsFilter = createErrorsFilter([
	[AdjustmentNotFoundError, HttpStatus.NOT_FOUND]
]);
