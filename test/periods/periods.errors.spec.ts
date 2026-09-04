import { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { FILTER_CATCH_EXCEPTIONS } from "@nestjs/common/constants";

import { DomainError } from "../../src/common/errors/domain.error";
import {
	InvalidPeriodError,
	PeriodAlreadyExistsError,
	PeriodNotFoundError,
	PeriodsErrorsFilter
} from "../../src/periods/periods.errors";

const YEAR = 2026;
const MONTH = 9;

describe("periods errors", () => {
	it.each([
		{
			error: new PeriodNotFoundError(YEAR, MONTH),
			statusCode: 404,
			code: "PERIOD_NOT_FOUND",
			message: "The month does not exist"
		},
		{
			error: new PeriodAlreadyExistsError(YEAR, MONTH),
			statusCode: 409,
			code: "PERIOD_ALREADY_EXISTS",
			message: "That month already exists"
		},
		{
			error: new InvalidPeriodError(YEAR, MONTH),
			statusCode: 400,
			code: "INVALID_PERIOD",
			message: "The month is out of the allowed range"
		}
	])(
		"answers $code with status $statusCode and its Spanish message",
		({ error, statusCode, code, message }) => {
			const { status, json } = catchWith(
				new PeriodsErrorsFilter(),
				error
			);

			expect(error.code).toBe(code);
			expect(error.message).toBe(message);
			expect(status).toHaveBeenCalledWith(statusCode);
			expect(json).toHaveBeenCalledWith({ statusCode, code, message });
		}
	);

	it("catches exactly the errors of the periods module", () => {
		expect(
			Reflect.getMetadata(FILTER_CATCH_EXCEPTIONS, PeriodsErrorsFilter)
		).toEqual([
			PeriodNotFoundError,
			PeriodAlreadyExistsError,
			InvalidPeriodError
		]);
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
