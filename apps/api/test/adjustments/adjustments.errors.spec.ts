import { ArgumentsHost } from "@nestjs/common";

import {
	AdjustmentNotFoundError,
	AdjustmentsErrorsFilter
} from "../../src/adjustments/adjustments.errors";

describe("adjustments errors", () => {
	it("answers ADJUSTMENT_NOT_FOUND with status 404", () => {
		const json = jest.fn();
		const status = jest.fn(() => ({ json }));
		const host = {
			switchToHttp: () => ({ getResponse: () => ({ status }) })
		} as unknown as ArgumentsHost;

		new AdjustmentsErrorsFilter().catch(
			new AdjustmentNotFoundError("0f1e2d3c-4b5a-4968-8776-655443322110"),
			host
		);

		expect(status).toHaveBeenCalledWith(404);
		expect(json).toHaveBeenCalledWith({
			statusCode: 404,
			code: "ADJUSTMENT_NOT_FOUND",
			message: "The adjustment does not exist"
		});
	});
});
