import type { Response } from "supertest";

import type { TransactionPeriod } from "../../src/transactions/interfaces/transaction-period.interface";
import { api } from "./app.helper";
import { createUserWithSession } from "./auth.helper";
import { createPeriod } from "./factories.helper";

export type Method = "get" | "post" | "patch" | "delete";

export const YEAR = 2026;
export const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

export interface UserMonths {
	userId: string;
	authorization: string;
	months: TransactionPeriod[];
}

export async function send(
	method: Method,
	path: string,
	authorization?: string,
	body?: object
): Promise<Response> {
	const request = api()[method](`/v1${path}`);
	if (authorization) void request.set("Authorization", authorization);

	return await (body === undefined ? request : request.send(body));
}

export async function setupMonths(...months: number[]): Promise<UserMonths> {
	const { user, authorization } = await createUserWithSession();
	const periods: TransactionPeriod[] = [];
	for (const month of months)
		periods.push(await createPeriod(user.id, YEAR, month));

	return { userId: user.id, authorization, months: periods };
}

export function monthPath(month: number, path = ""): string {
	return `/periods/${YEAR}/${month}${path}`;
}
