import { HttpStatus } from "@nestjs/common";

import { DomainError } from "../common/errors/domain.error";
import { createErrorsFilter } from "../common/filters/create-errors-filter";
import type { ShareType } from "./types/share-type.type";

export class TransactionNotFoundError extends DomainError {
	readonly code = "TRANSACTION_NOT_FOUND";

	constructor(readonly transactionId: string) {
		super("El movimiento no existe");
	}
}

export class TransactionItemNotFoundError extends DomainError {
	readonly code = "TRANSACTION_ITEM_NOT_FOUND";

	constructor(readonly itemId: string) {
		super("El ítem no existe");
	}
}

export class TransactionAmountFromItemsError extends DomainError {
	readonly code = "TRANSACTION_AMOUNT_FROM_ITEMS";

	constructor(readonly transactionId: string) {
		super("El monto de un movimiento con ítems es la suma de sus ítems");
	}
}

export class TransactionAmountOutOfRangeError extends DomainError {
	readonly code = "TRANSACTION_AMOUNT_OUT_OF_RANGE";

	constructor(readonly transactionId: string) {
		super("La suma de los ítems queda fuera del rango permitido");
	}
}

export class TransactionShareOutOfRangeError extends DomainError {
	readonly code = "TRANSACTION_SHARE_OUT_OF_RANGE";

	constructor(readonly transactionId: string) {
		super(
			"La suma de las partes de los ítems queda fuera del rango permitido"
		);
	}
}

export class InvalidShareError extends DomainError {
	readonly code = "INVALID_SHARE";

	constructor(
		readonly shareType: ShareType | null,
		readonly shareValue: number | null
	) {
		super("La parte no es válida para ese tipo de reparto");
	}
}

export const TransactionsErrorsFilter = createErrorsFilter([
	[TransactionNotFoundError, HttpStatus.NOT_FOUND],
	[TransactionItemNotFoundError, HttpStatus.NOT_FOUND],
	[TransactionAmountFromItemsError, HttpStatus.CONFLICT],
	[TransactionAmountOutOfRangeError, HttpStatus.UNPROCESSABLE_ENTITY],
	[TransactionShareOutOfRangeError, HttpStatus.UNPROCESSABLE_ENTITY],
	[InvalidShareError, HttpStatus.UNPROCESSABLE_ENTITY]
]);
