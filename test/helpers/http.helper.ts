import { Response } from "supertest";

interface ErrorBody {
	statusCode: number;
	message: string | string[];
	error?: string;
}

export function expectError(response: Response, statusCode: number): void {
	expect(response.status).toBe(statusCode);
	expect(response.body).toMatchObject({ statusCode });
}

export function expectValidationError(
	response: Response,
	fields: string[]
): void {
	expectError(response, 422);
	const { message } = response.body as ErrorBody;
	const messages = Array.isArray(message) ? message : [message];
	for (const field of fields)
		expect(messages.some(text => text.startsWith(`${field} `))).toBe(true);
}

export function keysOf(body: unknown): string[] {
	return Object.keys(body as object).sort();
}
