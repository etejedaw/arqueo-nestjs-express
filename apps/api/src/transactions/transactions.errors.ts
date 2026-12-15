import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";
import type { FieldError } from "../common/validation/field-error.interface";
import { VALIDATION_FAILED_MESSAGE } from "../common/validation/validation-exception.factory";
import type { ShareType } from "./types/share-type.type";

export class TransactionNotFoundError extends DomainError {
	readonly code = "TRANSACTION_NOT_FOUND";

	constructor(readonly transactionId: string) {
		super("The transaction does not exist");
	}
}

export class TransactionItemNotFoundError extends DomainError {
	readonly code = "TRANSACTION_ITEM_NOT_FOUND";

	constructor(readonly itemId: string) {
		super("The item does not exist");
	}
}

export class TransactionAmountFromItemsError extends DomainError {
	readonly code = "TRANSACTION_AMOUNT_FROM_ITEMS";

	constructor(readonly transactionId: string) {
		super("The amount of a transaction with items is the sum of its items");
	}
}

export class TransactionAmountOutOfRangeError extends DomainError {
	readonly code = "TRANSACTION_AMOUNT_OUT_OF_RANGE";

	constructor(readonly transactionId: string) {
		super("The sum of the items is out of the allowed range");
	}
}

export class TransactionShareOutOfRangeError extends DomainError {
	readonly code = "TRANSACTION_SHARE_OUT_OF_RANGE";

	constructor(readonly transactionId: string) {
		super("The sum of the item shares is out of the allowed range");
	}
}

export class InvalidShareError extends DomainError {
	readonly code = "INVALID_SHARE";

	constructor(
		readonly shareType: ShareType | null,
		readonly shareValue: number | null
	) {
		super("The share is not valid for that share type");
	}
}

export class InvalidDebtorError extends DomainError {
	readonly code = "VALIDATION_FAILED";
	readonly details: FieldError[];

	constructor(message: string) {
		super(VALIDATION_FAILED_MESSAGE);
		this.details = [{ field: "debtor", messages: [message] }];
	}
}

export class InstallmentAlreadySetError extends DomainError {
	readonly code = "INSTALLMENT_ALREADY_SET";

	constructor(readonly transactionId: string) {
		super("The transaction is already an installment");
	}
}

export class TransactionAlreadyInSeriesError extends DomainError {
	readonly code = "TRANSACTION_ALREADY_IN_SERIES";

	constructor(readonly transactionId: string) {
		super("The transaction already belongs to a series");
	}
}

export class TransactionSeriesChangedError extends Error {
	constructor(readonly transactionId: string) {
		super(
			"The series of the transaction changed while it was being locked"
		);
		this.name = new.target.name;
	}
}

export const TransactionsErrorsFilter = createErrorsFilter([
	[TransactionNotFoundError, HttpStatus.NOT_FOUND],
	[TransactionItemNotFoundError, HttpStatus.NOT_FOUND],
	[TransactionAmountFromItemsError, HttpStatus.CONFLICT],
	[TransactionAmountOutOfRangeError, HttpStatus.UNPROCESSABLE_ENTITY],
	[TransactionShareOutOfRangeError, HttpStatus.UNPROCESSABLE_ENTITY],
	[InvalidShareError, HttpStatus.UNPROCESSABLE_ENTITY],
	[InvalidDebtorError, HttpStatus.UNPROCESSABLE_ENTITY],
	[InstallmentAlreadySetError, HttpStatus.CONFLICT],
	[TransactionAlreadyInSeriesError, HttpStatus.CONFLICT]
]);
