import { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { FILTER_CATCH_EXCEPTIONS } from "@nestjs/common/constants";

import { DomainError } from "../../src/common/errors/domain.error";
import {
	MonthsErrorsFilter,
	SummaryOutOfRangeError
} from "../../src/months/months.errors";

describe("months errors", () => {
	it("answers SUMMARY_OUT_OF_RANGE with status 422 and its Spanish message", () => {
		const error = new SummaryOutOfRangeError();
		const message =
			"Un total del resumen del mes queda fuera del rango permitido";

		const { status, json } = catchWith(new MonthsErrorsFilter(), error);

		expect(error.code).toBe("SUMMARY_OUT_OF_RANGE");
		expect(error.message).toBe(message);
		expect(status).toHaveBeenCalledWith(422);
		expect(json).toHaveBeenCalledWith({
			statusCode: 422,
			code: "SUMMARY_OUT_OF_RANGE",
			message
		});
	});

	it("catches exactly the errors of the months module", () => {
		expect(
			Reflect.getMetadata(FILTER_CATCH_EXCEPTIONS, MonthsErrorsFilter)
		).toEqual([SummaryOutOfRangeError]);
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
