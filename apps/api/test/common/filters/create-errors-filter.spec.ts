import { ArgumentsHost, HttpStatus } from "@nestjs/common";
import { FILTER_CATCH_EXCEPTIONS } from "@nestjs/common/constants";

import { DomainError } from "../../../src/common/errors/domain.error";
import { createErrorsFilter } from "../../../src/common/filters/create-errors-filter";

class RecordNotFoundError extends DomainError {
	readonly code = "RECORD_NOT_FOUND";

	constructor() {
		super("The record does not exist");
	}
}

class DuplicateRecordError extends DomainError {
	readonly code = "DUPLICATE_RECORD";

	constructor() {
		super("The record already exists");
	}
}

class ArchivedRecordNotFoundError extends RecordNotFoundError {}

class InvalidRecordError extends DomainError {
	readonly code = "INVALID_RECORD";
	readonly details = [{ field: "name", messages: ["Is required"] }];

	constructor() {
		super("The record is not valid");
	}
}

class OtherError extends DomainError {
	readonly code = "OTHER";
}

const RecordsErrorsFilter = createErrorsFilter([
	[RecordNotFoundError, HttpStatus.NOT_FOUND],
	[DuplicateRecordError, HttpStatus.CONFLICT],
	[InvalidRecordError, HttpStatus.UNPROCESSABLE_ENTITY]
]);

function createHostMock() {
	const response = {
		status: jest.fn().mockReturnThis(),
		json: jest.fn()
	};
	const host = {
		switchToHttp: () => ({ getResponse: () => response })
	} as unknown as ArgumentsHost;

	return { host, response };
}

describe("createErrorsFilter", () => {
	it("answers a mapped error with its status, code and message", () => {
		const { host, response } = createHostMock();

		new RecordsErrorsFilter().catch(new RecordNotFoundError(), host);

		expect(response.status).toHaveBeenCalledWith(404);
		expect(response.json).toHaveBeenCalledWith({
			statusCode: 404,
			code: "RECORD_NOT_FOUND",
			message: "The record does not exist"
		});
	});

	it("answers the details of an error that has them", () => {
		const { host, response } = createHostMock();

		new RecordsErrorsFilter().catch(new InvalidRecordError(), host);

		expect(response.json).toHaveBeenCalledWith({
			statusCode: 422,
			code: "INVALID_RECORD",
			message: "The record is not valid",
			details: [{ field: "name", messages: ["Is required"] }]
		});
	});

	it("uses the status mapped to each error", () => {
		const { host, response } = createHostMock();

		new RecordsErrorsFilter().catch(new DuplicateRecordError(), host);

		expect(response.status).toHaveBeenCalledWith(409);
		expect(response.json).toHaveBeenCalledWith({
			statusCode: 409,
			code: "DUPLICATE_RECORD",
			message: "The record already exists"
		});
	});

	it("answers a subclass with the status of its mapped parent", () => {
		const { host, response } = createHostMock();

		new RecordsErrorsFilter().catch(
			new ArchivedRecordNotFoundError(),
			host
		);

		expect(response.status).toHaveBeenCalledWith(404);
		expect(response.json).toHaveBeenCalledWith(
			expect.objectContaining({ code: "RECORD_NOT_FOUND" })
		);
	});

	it("catches exactly the mapped error classes", () => {
		expect(
			Reflect.getMetadata(FILTER_CATCH_EXCEPTIONS, RecordsErrorsFilter)
		).toEqual([
			RecordNotFoundError,
			DuplicateRecordError,
			InvalidRecordError
		]);
	});

	it("creates an independent filter class for each table", () => {
		const OtherErrorsFilter = createErrorsFilter([
			[OtherError, HttpStatus.CONFLICT]
		]);

		expect(OtherErrorsFilter).not.toBe(RecordsErrorsFilter);
		expect(
			Reflect.getMetadata(FILTER_CATCH_EXCEPTIONS, OtherErrorsFilter)
		).toEqual([OtherError]);
		expect(
			Reflect.getMetadata(FILTER_CATCH_EXCEPTIONS, RecordsErrorsFilter)
		).toEqual([
			RecordNotFoundError,
			DuplicateRecordError,
			InvalidRecordError
		]);
	});
});
