import { HttpErrorResponse } from "@angular/common/http";

import { loadProblem } from "./load-problem";

function failure(status: number, code: string) {
	return new HttpErrorResponse({
		status,
		error: { statusCode: status, code, message: code }
	});
}

describe("loadProblem", () => {
	it("tells apart what is missing from what failed", () => {
		expect(loadProblem(undefined)).toBeNull();
		expect(loadProblem(failure(404, "PERIOD_NOT_FOUND"))).toBe(
			"missing-month"
		);
		expect(loadProblem(failure(404, "CONTACT_NOT_FOUND"))).toBe(
			"missing-contact"
		);
		expect(loadProblem(failure(500, "INTERNAL_ERROR"))).toBe("failed");
		expect(loadProblem(new HttpErrorResponse({ status: 0 }))).toBe(
			"failed"
		);
	});
});
