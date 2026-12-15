import { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { FILTER_CATCH_EXCEPTIONS } from "@nestjs/common/constants";

import { DomainError } from "../../src/common/errors/domain.error";
import {
	InstallmentAlreadySetError,
	InvalidDebtorError,
	InvalidShareError,
	TransactionAlreadyInSeriesError,
	TransactionAmountFromItemsError,
	TransactionAmountOutOfRangeError,
	TransactionItemNotFoundError,
	TransactionNotFoundError,
	TransactionSeriesChangedError,
	TransactionsErrorsFilter,
	TransactionShareOutOfRangeError
} from "../../src/transactions/transactions.errors";

const TRANSACTION_ID = "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76";
const ITEM_ID = "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b";

describe("transactions errors", () => {
	it.each([
		{
			error: new TransactionNotFoundError(TRANSACTION_ID),
			statusCode: 404,
			code: "TRANSACTION_NOT_FOUND",
			message: "The transaction does not exist"
		},
		{
			error: new TransactionItemNotFoundError(ITEM_ID),
			statusCode: 404,
			code: "TRANSACTION_ITEM_NOT_FOUND",
			message: "The item does not exist"
		},
		{
			error: new TransactionAmountFromItemsError(TRANSACTION_ID),
			statusCode: 409,
			code: "TRANSACTION_AMOUNT_FROM_ITEMS",
			message:
				"The amount of a transaction with items is the sum of its items"
		},
		{
			error: new TransactionAmountOutOfRangeError(TRANSACTION_ID),
			statusCode: 422,
			code: "TRANSACTION_AMOUNT_OUT_OF_RANGE",
			message: "The sum of the items is out of the allowed range"
		},
		{
			error: new TransactionShareOutOfRangeError(TRANSACTION_ID),
			statusCode: 422,
			code: "TRANSACTION_SHARE_OUT_OF_RANGE",
			message: "The sum of the item shares is out of the allowed range"
		},
		{
			error: new InvalidShareError("percent", 150),
			statusCode: 422,
			code: "INVALID_SHARE",
			message: "The share is not valid for that share type"
		},
		{
			error: new InvalidShareError(null, 50),
			statusCode: 422,
			code: "INVALID_SHARE",
			message: "The share is not valid for that share type"
		},
		{
			error: new InstallmentAlreadySetError(TRANSACTION_ID),
			statusCode: 409,
			code: "INSTALLMENT_ALREADY_SET",
			message: "The transaction is already an installment"
		},
		{
			error: new TransactionAlreadyInSeriesError(TRANSACTION_ID),
			statusCode: 409,
			code: "TRANSACTION_ALREADY_IN_SERIES",
			message: "The transaction already belongs to a series"
		}
	])(
		"answers $code with status $statusCode and its Spanish message",
		({ error, statusCode, code, message }) => {
			const { status, json } = catchWith(
				new TransactionsErrorsFilter(),
				error
			);

			expect(error.code).toBe(code);
			expect(error.message).toBe(message);
			expect(status).toHaveBeenCalledWith(statusCode);
			expect(json).toHaveBeenCalledWith({ statusCode, code, message });
		}
	);

	it("keeps the ids and the rejected share on the errors", () => {
		expect(new TransactionNotFoundError(TRANSACTION_ID).transactionId).toBe(
			TRANSACTION_ID
		);
		expect(new TransactionItemNotFoundError(ITEM_ID).itemId).toBe(ITEM_ID);
		expect(
			new InstallmentAlreadySetError(TRANSACTION_ID).transactionId
		).toBe(TRANSACTION_ID);
		expect(
			new TransactionAlreadyInSeriesError(TRANSACTION_ID).transactionId
		).toBe(TRANSACTION_ID);
		expect(new InvalidShareError("fixed", null)).toMatchObject({
			shareType: "fixed",
			shareValue: null
		});
	});

	it("answers an invalid debtor as a validation error on its field", () => {
		const { status, json } = catchWith(
			new TransactionsErrorsFilter(),
			new InvalidDebtorError("Can only be set on an installment")
		);

		expect(status).toHaveBeenCalledWith(422);
		expect(json).toHaveBeenCalledWith({
			statusCode: 422,
			code: "VALIDATION_FAILED",
			message: "Check the data you entered",
			details: [
				{
					field: "debtor",
					messages: ["Can only be set on an installment"]
				}
			]
		});
	});

	it("catches exactly the errors of the transactions module", () => {
		expect(
			Reflect.getMetadata(
				FILTER_CATCH_EXCEPTIONS,
				TransactionsErrorsFilter
			)
		).toEqual([
			TransactionNotFoundError,
			TransactionItemNotFoundError,
			TransactionAmountFromItemsError,
			TransactionAmountOutOfRangeError,
			TransactionShareOutOfRangeError,
			InvalidShareError,
			InvalidDebtorError,
			InstallmentAlreadySetError,
			TransactionAlreadyInSeriesError
		]);
	});

	it("keeps the series change out of the domain errors, so it never reaches the client as one", () => {
		const error = new TransactionSeriesChangedError(TRANSACTION_ID);

		expect(error).not.toBeInstanceOf(DomainError);
		expect(error).toMatchObject({
			name: "TransactionSeriesChangedError",
			transactionId: TRANSACTION_ID
		});
	});
});

function catchWith(filter: ExceptionFilter, error: DomainError) {
	const json = jest.fn();
	const status = jest.fn().mockReturnValue({ json });
	const host = {
		switchToHttp: () => ({ getResponse: () => ({ status }) })
	} as unknown as ArgumentsHost;

	filter.catch(error, host);

	return { status, json };
}
