import { HttpErrorResponse } from "@angular/common/http";

import { apiErrorCode } from "../../core/utils/api-error";

const NOT_FOUND_STATUS = 404;

export type LoadProblem = "missing-month" | "missing-contact" | "failed";

export function isNotFound(error: unknown): boolean {
	return (
		error instanceof HttpErrorResponse && error.status === NOT_FOUND_STATUS
	);
}

export function isMissingMonth(error: unknown): boolean {
	return isNotFound(error) && apiErrorCode(error) === "PERIOD_NOT_FOUND";
}

export function isMissingContact(error: unknown): boolean {
	return isNotFound(error) && apiErrorCode(error) === "CONTACT_NOT_FOUND";
}

export function loadProblem(error: unknown): LoadProblem | null {
	if (!error) {
		return null;
	}
	if (isMissingMonth(error)) {
		return "missing-month";
	}
	return isMissingContact(error) ? "missing-contact" : "failed";
}
