import type { Response } from "supertest";

import { User } from "../../src/users/entities/user.entity";
import { api } from "./app.helper";
import { HttpSession, loginOverHttp } from "./auth.helper";
import { createUserWithPassword, DEFAULT_PASSWORD } from "./factories.helper";

export const JOURNEY_EMAIL = "ada@arqueo.local";
export const JOURNEY_ADMIN_EMAIL = "grace@arqueo.local";

const ACCESS_TOKEN_LIFETIME_MS = 3_600_000;

export interface JourneyUser extends HttpSession {
	userId: string;
}

export async function startJourney(
	email = JOURNEY_EMAIL,
	overrides: Partial<User> = {}
): Promise<JourneyUser> {
	const user = await createUserWithPassword(
		DEFAULT_PASSWORD,
		Object.assign({}, overrides, { email })
	);

	return { userId: user.id, ...(await loginOverHttp(email)) };
}

export async function postMonth(
	authorization: string,
	year: number,
	month: number
): Promise<Response> {
	return await api()
		.post("/v1/periods")
		.set("Authorization", authorization)
		.send({ year, month });
}

export async function deleteMonth(
	authorization: string,
	year: number,
	month: number
): Promise<Response> {
	return await api()
		.delete(`/v1/periods/${year}/${month}`)
		.set("Authorization", authorization);
}

export async function postSection(
	authorization: string,
	year: number,
	month: number,
	body: Record<string, unknown>
): Promise<Response> {
	return await api()
		.post(`/v1/periods/${year}/${month}/sections`)
		.set("Authorization", authorization)
		.send(body);
}

export async function getSections(
	authorization: string,
	year: number,
	month: number
): Promise<Response> {
	return await api()
		.get(`/v1/periods/${year}/${month}/sections`)
		.set("Authorization", authorization);
}

export async function deleteSection(
	authorization: string,
	year: number,
	month: number,
	sectionId: string
): Promise<Response> {
	return await api()
		.delete(`/v1/periods/${year}/${month}/sections/${sectionId}`)
		.set("Authorization", authorization);
}

export async function setActiveOverHttp(
	adminAuthorization: string,
	userId: string,
	active: boolean
): Promise<Response> {
	return await api()
		.patch(
			`/v1/admin/users/${userId}/${active ? "reactivate" : "deactivate"}`
		)
		.set("Authorization", adminAuthorization);
}

export function idOf(response: Response): string {
	return (response.body as { id: string }).id;
}

export function expireAccessTokens(): void {
	const realNow = Date.now.bind(Date);
	jest.spyOn(Date, "now").mockImplementation(
		() => realNow() + 2 * ACCESS_TOKEN_LIFETIME_MS
	);
}
