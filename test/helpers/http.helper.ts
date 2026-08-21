import { Response } from "supertest";

import type { FieldError } from "../../src/common/validation/field-error.interface";

interface ErrorBody {
	statusCode: number;
	code: string;
	message: string;
	details?: FieldError[];
}

const ERROR_CODE_PATTERN = /^[A-Z]+(?:_[A-Z]+)*$/;

export function expectError(
	response: Response,
	statusCode: number,
	code?: string
): void {
	expect(response.status).toBe(statusCode);
	const body = response.body as ErrorBody;
	expect(body).toEqual({
		statusCode,
		code: code ?? (expect.stringMatching(ERROR_CODE_PATTERN) as string),
		message: expect.any(String) as string,
		...("details" in body && { details: expect.any(Array) as unknown })
	});
}

export function detailsOf(response: Response): FieldError[] {
	return (response.body as ErrorBody).details ?? [];
}

export function expectValidationError(
	response: Response,
	fields: string[]
): void {
	expectError(response, 422, "VALIDATION_FAILED");
	const details = detailsOf(response);
	for (const detail of details) expect(detail.messages).toHaveLength(1);
	expect(details.map(({ field }) => field)).toEqual(
		expect.arrayContaining(fields)
	);
}

export function expectUnknownFields(
	response: Response,
	fields: string[]
): void {
	expectValidationError(response, fields);
	for (const field of fields)
		expect(detailsOf(response)).toContainEqual({
			field,
			messages: ["Este campo no está permitido"]
		});
}

export function keysOf(body: unknown): string[] {
	return Object.keys(body as object).sort();
}
