import { HttpErrorResponse } from "@angular/common/http";

import { type ApiErrorBody } from "../models";

function isApiErrorBody(body: unknown): body is ApiErrorBody {
	if (typeof body !== "object" || body === null) {
		return false;
	}
	const { code, message } = body as Partial<ApiErrorBody>;
	return typeof code === "string" && typeof message === "string";
}

export function apiErrorBody(error: unknown): ApiErrorBody | null {
	if (!(error instanceof HttpErrorResponse)) {
		return null;
	}
	return isApiErrorBody(error.error) ? error.error : null;
}

export function apiErrorCode(error: unknown): string | null {
	return apiErrorBody(error)?.code ?? null;
}
