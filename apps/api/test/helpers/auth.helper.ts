import { JwtService } from "@nestjs/jwt";
import type { Response } from "supertest";

import { User } from "../../src/users/entities/user.entity";
import { api, testApp } from "./app.helper";
import { createUser, DEFAULT_PASSWORD } from "./factories.helper";

const REFRESH_COOKIE = "refresh_token";

export interface HttpSession {
	authorization: string;
	refreshToken: string;
}

export function bearer(accessToken: string): string {
	return `Bearer ${accessToken}`;
}

const MS_PER_SECOND = 1_000;

interface AccessTokenOptions {
	expiresIn?: number;
	secret?: string;
	issuedAt?: Date;
}

export async function signAccessToken(
	userId: string,
	{ expiresIn, secret, issuedAt }: AccessTokenOptions = {}
): Promise<string> {
	return await testApp()
		.get(JwtService)
		.signAsync(
			{
				sub: userId,
				...(issuedAt === undefined
					? {}
					: { iat: Math.floor(issuedAt.getTime() / MS_PER_SECOND) })
			},
			{
				...(expiresIn === undefined ? {} : { expiresIn }),
				...(secret === undefined ? {} : { secret })
			}
		);
}

export async function createUserWithSession(
	overrides: Partial<User> = {}
): Promise<{ user: User; authorization: string }> {
	const user = await createUser(overrides);

	return { user, authorization: bearer(await signAccessToken(user.id)) };
}

export async function loginOverHttp(
	email: string,
	password = DEFAULT_PASSWORD
): Promise<HttpSession> {
	const response = await api()
		.post("/v1/auth/login")
		.send({ email, password });
	expect(response.status).toBe(200);

	return httpSessionOf(response);
}

export async function refreshOverHttp(
	refreshToken: string
): Promise<HttpSession> {
	const response = await api()
		.post("/v1/auth/refresh")
		.set("Cookie", `${REFRESH_COOKIE}=${refreshToken}`);
	expect(response.status).toBe(200);

	return httpSessionOf(response);
}

function httpSessionOf(response: Response): HttpSession {
	const header = response.headers["set-cookie"] as unknown;
	const cookies = Array.isArray(header) ? (header as string[]) : [];
	const cookie = cookies.find(value =>
		value.startsWith(`${REFRESH_COOKIE}=`)
	);
	const refreshToken =
		cookie?.split(";")[0].slice(REFRESH_COOKIE.length + 1) ?? "";
	expect(refreshToken).not.toBe("");

	return {
		authorization: bearer(
			(response.body as { accessToken: string }).accessToken
		),
		refreshToken
	};
}
