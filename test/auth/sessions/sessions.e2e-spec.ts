import type { Response, Test } from "supertest";
import { DataSource, Repository } from "typeorm";

import { RefreshToken } from "../../../src/auth/sessions/entities/refresh-token.entity";
import {
	generateRefreshToken,
	hashRefreshToken
} from "../../../src/auth/sessions/helpers/refresh-token.helper";
import { REUSE_GRACE_PERIOD_MS } from "../../../src/auth/sessions/sessions.constants";
import { User } from "../../../src/users/entities/user.entity";
import { api, testApp, useTestApp } from "../../helpers/app.helper";
import { bearer, signAccessToken } from "../../helpers/auth.helper";
import {
	createUser,
	createUserWithPassword,
	DEFAULT_PASSWORD,
	usersRepository
} from "../../helpers/factories.helper";
import { expectError, keysOf } from "../../helpers/http.helper";

const LOGIN_PATH = "/v1/auth/login";
const REFRESH_PATH = "/v1/auth/refresh";
const LOGOUT_PATH = "/v1/auth/logout";
const ME_PATH = "/v1/users/me";
const REFRESH_COOKIE = "refresh_token";
const COOKIE_PATH = "/v1/auth";
const REFRESH_TOKEN_LIFETIME_MS = 7 * 86_400_000;
const COOKIE_DATE_PRECISION_MS = 1_000;
const PARALLEL_REFRESHES = 6;
const EPOCH = new Date(0);
const ADA_EMAIL = "ada@arqueo.local";

interface Cookie {
	value: string;
	attributes: Record<string, string | true>;
}

useTestApp();

describe("POST /v1/auth/login", () => {
	it("sets the refresh token in an HttpOnly, Secure and SameSite=Strict cookie scoped to /v1/auth", async () => {
		await createAda();

		const response = await login();
		const cookie = refreshCookieOf(response);

		expect(response.status).toBe(200);
		expect(keysOf(response.body)).toEqual(["accessToken"]);
		expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{86}$/);
		expect(cookie?.attributes).toMatchObject({
			path: COOKIE_PATH,
			httponly: true,
			secure: true,
			samesite: "Strict"
		});
	});

	it("never puts the refresh token in the body", async () => {
		await createAda();

		const response = await login();
		const cookie = refreshCookieOf(response);

		expect(JSON.stringify(response.body)).not.toContain(cookie?.value);
	});

	it("makes the cookie last the whole refresh token lifetime", async () => {
		await createAda();

		const before = Date.now();
		const response = await login();
		const after = Date.now();

		expectExpiresWithin(refreshCookieOf(response), before, after);
	});

	it("stores only the hash of the refresh token, with its expiration and not rotated", async () => {
		const ada = await createAda();

		const before = Date.now();
		const response = await login();
		const after = Date.now();
		const token = refreshCookieOf(response)?.value ?? "";
		const [stored] = await refreshTokensOf(ada.id);

		expect(await refreshTokens().count()).toBe(1);
		expect(stored.tokenHash).toBe(hashRefreshToken(token));
		expect(stored.tokenHash).not.toContain(token);
		expect(stored.rotatedAt).toBeNull();
		expect(stored.expiresAt.getTime()).toBeGreaterThanOrEqual(
			before + REFRESH_TOKEN_LIFETIME_MS
		);
		expect(stored.expiresAt.getTime()).toBeLessThanOrEqual(
			after + REFRESH_TOKEN_LIFETIME_MS
		);
	});

	it("opens a separate session on each login", async () => {
		const ada = await createAda();

		const first = await login();
		const second = await login();

		expect(refreshCookieOf(first)?.value).not.toBe(
			refreshCookieOf(second)?.value
		);
		expect(await refreshTokensOf(ada.id)).toHaveLength(2);
	});

	it("sets no cookie and stores no session when the credentials are wrong", async () => {
		await createAda();

		const response = await api()
			.post(LOGIN_PATH)
			.send({ email: ADA_EMAIL, password: "wrong-password" });

		expectError(response, 401, "INVALID_CREDENTIALS");
		expect(refreshCookieOf(response)).toBeUndefined();
		expect(await refreshTokens().count()).toBe(0);
	});

	it("issues a refresh token that POST /auth/refresh accepts", async () => {
		await createAda();

		const response = await login();
		const refresh = await refreshRequest(refreshCookieOf(response)?.value);

		expect(refresh.status).toBe(200);
	});
});

describe("POST /v1/auth/refresh", () => {
	describe("successful refresh", () => {
		it("answers 200 with only a new access token that identifies the user", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);

			const response = await refreshRequest(token);
			const me = await api()
				.get(ME_PATH)
				.set("Authorization", bearer(accessTokenOf(response)));

			expect(response.status).toBe(200);
			expect(keysOf(response.body)).toEqual(["accessToken"]);
			expect(me.status).toBe(200);
			expect(me.body).toMatchObject({ id: user.id });
		});

		it("rotates the cookie to a new refresh token with the same attributes", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);

			const response = await refreshRequest(token);
			const cookie = refreshCookieOf(response);

			expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{86}$/);
			expect(cookie?.value).not.toBe(token);
			expect(cookie?.attributes).toMatchObject({
				path: COOKIE_PATH,
				httponly: true,
				secure: true,
				samesite: "Strict"
			});
		});

		it("marks the used token as rotated and keeps it until it expires", async () => {
			const user = await createUser();
			const { token, refreshToken } = await createRefreshToken(user.id);

			const before = Date.now();
			await refreshRequest(token);
			const after = Date.now();
			const used = await refreshTokens().findOneByOrFail({
				id: refreshToken.id
			});

			expect(used.rotatedAt?.getTime()).toBeGreaterThanOrEqual(
				before - COOKIE_DATE_PRECISION_MS
			);
			expect(used.rotatedAt?.getTime()).toBeLessThanOrEqual(after);
			expect(used.expiresAt).toEqual(refreshToken.expiresAt);
		});

		it("gives the new token the whole lifetime, not what was left of the old one", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id, {
				expiresAt: new Date(Date.now() + 60_000)
			});

			const before = Date.now();
			const response = await refreshRequest(token);
			const after = Date.now();
			const replacement = await storedTokenOf(response);

			expectExpiresWithin(refreshCookieOf(response), before, after);
			expect(replacement.rotatedAt).toBeNull();
			expect(replacement.userId).toBe(user.id);
			expect(replacement.expiresAt.getTime()).toBeGreaterThanOrEqual(
				before + REFRESH_TOKEN_LIFETIME_MS
			);
		});

		it("keeps refreshing with each new token in a chain", async () => {
			const user = await createUser();
			let { token } = await createRefreshToken(user.id);

			for (let round = 0; round < 3; round++) {
				const response = await refreshRequest(token);
				expect(response.status).toBe(200);
				token = refreshCookieOf(response)?.value ?? "";
			}

			const stored = await refreshTokensOf(user.id);
			expect(stored).toHaveLength(4);
			expect(stored.filter(({ rotatedAt }) => !rotatedAt)).toHaveLength(
				1
			);
		});

		it("does not touch the other sessions of the user", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			const other = await createRefreshToken(user.id);

			await refreshRequest(token);

			expect(
				await refreshTokens().findOneByOrFail({
					id: other.refreshToken.id
				})
			).toMatchObject({ rotatedAt: null });
		});

		it("ignores an access token sent along with the cookie", async () => {
			const user = await createUser();
			const intruder = await createUser();
			const { token } = await createRefreshToken(user.id);

			const response = await refreshRequest(token).set(
				"Authorization",
				bearer(await signAccessToken(intruder.id))
			);
			const me = await api()
				.get(ME_PATH)
				.set("Authorization", bearer(accessTokenOf(response)));

			expect(me.body).toMatchObject({ id: user.id });
		});
	});

	describe("token reuse", () => {
		it("answers 409 to the old token inside the grace window, without closing sessions or touching the cookie", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			const other = await createRefreshToken(user.id);
			const first = await refreshRequest(token);

			const reuse = await refreshRequest(token);

			expectError(reuse, 409, "REFRESH_TOKEN_ALREADY_ROTATED");
			expect(reuse.headers["set-cookie"]).toBeUndefined();
			expect(await refreshTokensOf(user.id)).toHaveLength(3);
			expect(
				(await refreshRequest(refreshCookieOf(first)?.value)).status
			).toBe(200);
			expect((await refreshRequest(other.token)).status).toBe(200);
		});

		it("answers 409 at the edge of the grace window", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id, {
				rotatedAt: new Date(Date.now() - REUSE_GRACE_PERIOD_MS + 5_000)
			});

			const response = await refreshRequest(token);

			expectError(response, 409, "REFRESH_TOKEN_ALREADY_ROTATED");
			expect(await refreshTokensOf(user.id)).toHaveLength(1);
		});

		it("closes every session of the user when the old token comes back after the grace window", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			const other = await createRefreshToken(user.id);
			const first = await refreshRequest(token);
			await refreshTokens().update(
				{ tokenHash: hashRefreshToken(token) },
				{
					rotatedAt: new Date(
						Date.now() - REUSE_GRACE_PERIOD_MS - 1_000
					)
				}
			);

			const reuse = await refreshRequest(token);

			expectError(reuse, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(reuse);
			expect(await refreshTokensOf(user.id)).toHaveLength(0);
			expectError(
				await refreshRequest(refreshCookieOf(first)?.value),
				401,
				"INVALID_REFRESH_TOKEN"
			);
			expectError(
				await refreshRequest(other.token),
				401,
				"INVALID_REFRESH_TOKEN"
			);
		});

		it("does not close the sessions of other users on a reuse", async () => {
			const user = await createUser();
			const bystander = await createUser();
			const { token } = await createRefreshToken(user.id, {
				rotatedAt: new Date(Date.now() - REUSE_GRACE_PERIOD_MS - 1_000)
			});
			const theirs = await createRefreshToken(bystander.id);

			await refreshRequest(token);

			expect(await refreshTokensOf(bystander.id)).toHaveLength(1);
			expect((await refreshRequest(theirs.token)).status).toBe(200);
		});

		it("lets only one of several simultaneous refreshes with the same token rotate it", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);

			const responses = await Promise.all(
				Array.from({ length: PARALLEL_REFRESHES }, () =>
					refreshRequest(token)
				)
			);
			const statuses = responses.map(({ status }) => status).sort();

			expect(statuses).toEqual([
				200,
				...Array<number>(PARALLEL_REFRESHES - 1).fill(409)
			]);
			const stored = await refreshTokensOf(user.id);
			expect(stored).toHaveLength(2);
			expect(stored.filter(({ rotatedAt }) => !rotatedAt)).toHaveLength(
				1
			);
		});

		it("lets the winner of a simultaneous refresh keep its session", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);

			const responses = await Promise.all(
				Array.from({ length: PARALLEL_REFRESHES }, () =>
					refreshRequest(token)
				)
			);
			const winner = responses.find(({ status }) => status === 200);
			const next = await refreshRequest(refreshCookieOf(winner)?.value);

			expect(next.status).toBe(200);
		});
	});

	describe("invalid token", () => {
		it("answers 401 and clears the cookie without a cookie", async () => {
			const response = await api().post(REFRESH_PATH);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(response);
		});

		it.each([
			["an empty cookie", ""],
			["a token that was never issued", generateRefreshToken()],
			["a short garbage value", "abc"],
			["a huge value", "a".repeat(4_000)],
			["the word null", "null"],
			["a JSON cookie", 'j:{"token":"abc"}'],
			["a malformed percent encoding", "%E0%A4%A"],
			["SQL", "' OR 1=1 --"]
		])("answers 401 and clears the cookie with %s", async (_, value) => {
			const user = await createUser();
			await createRefreshToken(user.id);

			const response = await api()
				.post(REFRESH_PATH)
				.set("Cookie", `${REFRESH_COOKIE}=${value}`);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(response);
			expect(await refreshTokensOf(user.id)).toHaveLength(1);
		});

		it("answers 401 to a token with one character changed, without touching the real session", async () => {
			const user = await createUser();
			const { token, refreshToken } = await createRefreshToken(user.id);

			const response = await refreshRequest(
				withDifferentFirstCharacter(token)
			);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expect(
				await refreshTokens().findOneByOrFail({ id: refreshToken.id })
			).toMatchObject({ rotatedAt: null });
		});

		it("answers 401 to the hash stored in the database sent as the token", async () => {
			const user = await createUser();
			const { refreshToken } = await createRefreshToken(user.id);

			const response = await refreshRequest(refreshToken.tokenHash);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
		});

		it("answers 401 to an access token sent as the refresh token", async () => {
			const user = await createUser();

			const response = await refreshRequest(
				await signAccessToken(user.id)
			);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
		});

		it("answers 401 to the refresh token in another cookie or in the Authorization header", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);

			const otherCookie = await api()
				.post(REFRESH_PATH)
				.set("Cookie", `refreshToken=${token}`);
			const header = await api()
				.post(REFRESH_PATH)
				.set("Authorization", bearer(token));

			expectError(otherCookie, 401, "INVALID_REFRESH_TOKEN");
			expectError(header, 401, "INVALID_REFRESH_TOKEN");
		});

		it("answers 401 and clears the cookie with an expired token", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id, {
				expiresAt: new Date(Date.now() - 1_000)
			});

			const response = await refreshRequest(token);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(response);
			expect(await refreshTokensOf(user.id)).toHaveLength(1);
		});

		it("answers 401 to an expired token that was already rotated, without closing the other sessions", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id, {
				expiresAt: new Date(Date.now() - 1_000),
				rotatedAt: new Date(Date.now() - 60_000)
			});
			const other = await createRefreshToken(user.id);

			const response = await refreshRequest(token);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expect((await refreshRequest(other.token)).status).toBe(200);
		});
	});

	describe("user that changed", () => {
		it("answers 401 to a deactivated user and keeps the session unrotated", async () => {
			const user = await createUser();
			const { token, refreshToken } = await createRefreshToken(user.id);
			await usersRepository().softDelete(user.id);

			const response = await refreshRequest(token);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(response);
			expect(
				await refreshTokens().findOneByOrFail({ id: refreshToken.id })
			).toMatchObject({ rotatedAt: null });
		});

		it("lets the session of a reactivated user refresh again", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			await usersRepository().softDelete(user.id);
			await refreshRequest(token);
			await usersRepository().restore(user.id);

			const response = await refreshRequest(token);

			expect(response.status).toBe(200);
		});

		it("deletes the refresh tokens of a deleted user and answers 401", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			await usersRepository().delete(user.id);

			const response = await refreshRequest(token);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(response);
			expect(await refreshTokens().count()).toBe(0);
		});

		it("answers 401 to a user deactivated through the admin endpoint", async () => {
			const admin = await createUser({ isAdmin: true });
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			await api()
				.patch(`/v1/admin/users/${user.id}/deactivate`)
				.set("Authorization", bearer(await signAccessToken(admin.id)))
				.expect(204);

			const response = await refreshRequest(token);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expect(await refreshTokensOf(user.id)).toHaveLength(1);
		});
	});
});

describe("POST /v1/auth/logout", () => {
	it("answers 204, deletes the session and clears the cookie", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);

		const response = await logoutRequest(token);

		expect(response.status).toBe(204);
		expect(response.body).toEqual({});
		expectClearedCookie(response);
		expect(await refreshTokensOf(user.id)).toHaveLength(0);
	});

	it("keeps the other sessions of the user", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);
		const other = await createRefreshToken(user.id);

		await logoutRequest(token);

		expect(await refreshTokensOf(user.id)).toHaveLength(1);
		expect((await refreshRequest(other.token)).status).toBe(200);
	});

	it("rejects the logged out token as one that does not exist, without closing the other sessions", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);
		const other = await createRefreshToken(user.id);
		await logoutRequest(token);

		const response = await refreshRequest(token);

		expectError(response, 401, "INVALID_REFRESH_TOKEN");
		expectClearedCookie(response);
		expect((await refreshRequest(other.token)).status).toBe(200);
	});

	it("answers 204 and clears the cookie without a cookie", async () => {
		const response = await api().post(LOGOUT_PATH);

		expect(response.status).toBe(204);
		expectClearedCookie(response);
	});

	it("answers 204 with a token that does not exist, without touching other sessions", async () => {
		const user = await createUser();
		await createRefreshToken(user.id);

		const response = await logoutRequest(generateRefreshToken());

		expect(response.status).toBe(204);
		expect(await refreshTokensOf(user.id)).toHaveLength(1);
	});

	it("answers 204 to a second logout with the same token", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);

		const first = await logoutRequest(token);
		const second = await logoutRequest(token);

		expect(first.status).toBe(204);
		expect(second.status).toBe(204);
	});

	it("answers 204 to simultaneous logouts with the same token", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);

		const responses = await Promise.all([
			logoutRequest(token),
			logoutRequest(token),
			logoutRequest(token)
		]);

		for (const response of responses) expect(response.status).toBe(204);
		expect(await refreshTokensOf(user.id)).toHaveLength(0);
	});

	it("closes the session of a deactivated user too", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);
		await usersRepository().softDelete(user.id);

		const response = await logoutRequest(token);

		expect(response.status).toBe(204);
		expect(await refreshTokensOf(user.id)).toHaveLength(0);
	});

	it("deletes an already rotated token without closing its replacement", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);
		const refresh = await refreshRequest(token);

		await logoutRequest(token);

		expect(await refreshTokensOf(user.id)).toHaveLength(1);
		expect(
			(await refreshRequest(refreshCookieOf(refresh)?.value)).status
		).toBe(200);
	});
});

async function createAda(): Promise<User> {
	return await createUserWithPassword(DEFAULT_PASSWORD, {
		name: "Ada Lovelace",
		email: ADA_EMAIL
	});
}

function login(): Test {
	return api()
		.post(LOGIN_PATH)
		.send({ email: ADA_EMAIL, password: DEFAULT_PASSWORD });
}

function refreshRequest(token: string | undefined): Test {
	return api()
		.post(REFRESH_PATH)
		.set("Cookie", `${REFRESH_COOKIE}=${token ?? ""}`);
}

function logoutRequest(token: string): Test {
	return api().post(LOGOUT_PATH).set("Cookie", `${REFRESH_COOKIE}=${token}`);
}

function accessTokenOf(response: Response): string {
	return (response.body as { accessToken: string }).accessToken;
}

function refreshTokens(): Repository<RefreshToken> {
	return testApp().get(DataSource).getRepository(RefreshToken);
}

async function refreshTokensOf(userId: string): Promise<RefreshToken[]> {
	return await refreshTokens().find({
		where: { userId },
		order: { createdAt: "ASC", id: "ASC" }
	});
}

async function storedTokenOf(response: Response): Promise<RefreshToken> {
	return await refreshTokens().findOneByOrFail({
		tokenHash: hashRefreshToken(refreshCookieOf(response)?.value ?? "")
	});
}

async function createRefreshToken(
	userId: string,
	overrides: Partial<Pick<RefreshToken, "expiresAt" | "rotatedAt">> = {}
): Promise<{ token: string; refreshToken: RefreshToken }> {
	const token = generateRefreshToken();
	const refreshToken = await refreshTokens().save(
		refreshTokens().create({
			userId,
			tokenHash: hashRefreshToken(token),
			expiresAt: new Date(Date.now() + REFRESH_TOKEN_LIFETIME_MS),
			rotatedAt: null,
			...overrides
		})
	);

	return { token, refreshToken };
}

function refreshCookieOf(response: Response | undefined): Cookie | undefined {
	const header = response?.headers["set-cookie"] as unknown;
	const cookies = Array.isArray(header) ? (header as string[]) : [];
	const raw = cookies.find(cookie => cookie.startsWith(`${REFRESH_COOKIE}=`));
	if (!raw) return undefined;

	const [pair, ...attributes] = raw.split(";").map(part => part.trim());

	return {
		value: pair.slice(REFRESH_COOKIE.length + 1),
		attributes: Object.fromEntries(
			attributes.map(attribute => {
				const [name, ...value] = attribute.split("=");
				return [
					name.toLowerCase(),
					value.length > 0 ? value.join("=") : true
				];
			})
		)
	};
}

function expiresOf(cookie: Cookie | undefined): Date {
	return new Date(String(cookie?.attributes.expires));
}

function expectExpiresWithin(
	cookie: Cookie | undefined,
	before: number,
	after: number
): void {
	const expires = expiresOf(cookie).getTime();

	expect(expires).toBeGreaterThanOrEqual(
		before + REFRESH_TOKEN_LIFETIME_MS - COOKIE_DATE_PRECISION_MS
	);
	expect(expires).toBeLessThanOrEqual(after + REFRESH_TOKEN_LIFETIME_MS);
}

function expectClearedCookie(response: Response): void {
	const cookie = refreshCookieOf(response);

	expect(cookie?.value).toBe("");
	expect(expiresOf(cookie)).toEqual(EPOCH);
	expect(cookie?.attributes).toMatchObject({
		path: COOKIE_PATH,
		httponly: true,
		secure: true,
		samesite: "Strict"
	});
}

function withDifferentFirstCharacter(text: string): string {
	return (text.startsWith("A") ? "B" : "A") + text.slice(1);
}
