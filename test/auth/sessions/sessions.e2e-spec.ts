import { JwtService } from "@nestjs/jwt";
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
const PASSWORD_PATH = "/v1/users/me/password";
const ADMIN_USERS_PATH = "/v1/admin/users";
const REFRESH_COOKIE = "refresh_token";
const COOKIE_PATH = "/v1/auth";
const REFRESH_TOKEN_LIFETIME_MS = 7 * 86_400_000;
const COOKIE_DATE_PRECISION_MS = 1_000;
const PARALLEL_REFRESHES = 6;
const PARALLEL_LOGINS = 3;
const EPOCH = new Date(0);
const ADA_EMAIL = "ada@arqueo.local";
const JOURNEY_ADMIN_EMAIL = "grace@arqueo.local";
const NEW_PASSWORD = "Arriendo475000";
const MS_PER_SECOND = 1_000;
const LOCK_WAIT_ATTEMPTS = 500;
const LOCK_POLL_INTERVAL_MS = 10;

const MANIPULATED_REFRESH_TOKENS: [string, string][] = [
	["a short garbage value", "abc"],
	["a huge value", "a".repeat(4_000)],
	["the word null", "null"],
	["a JSON cookie", 'j:{"token":"abc"}'],
	["a malformed percent encoding", "%E0%A4%A"],
	["SQL", "' OR 1=1 --"]
];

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

describe("POST /v1/auth/login with unexpected input", () => {
	it("opens one session per click when the login button is double clicked", async () => {
		const ada = await createAda();

		const responses = await Promise.all(
			Array.from({ length: PARALLEL_LOGINS }, () => login())
		);
		const tokens = responses.map(
			response => refreshCookieOf(response)?.value ?? ""
		);

		for (const response of responses) expect(response.status).toBe(200);
		expect(new Set(tokens).size).toBe(PARALLEL_LOGINS);
		expect(await refreshTokensOf(ada.id)).toHaveLength(PARALLEL_LOGINS);
		for (const token of tokens)
			expect((await refreshRequest(token)).status).toBe(200);
	});

	it("stores no session when a wrong password is double clicked", async () => {
		await createAda();

		const responses = await Promise.all(
			[1, 2].map(() =>
				api()
					.post(LOGIN_PATH)
					.send({ email: ADA_EMAIL, password: "Wrong1234" })
			)
		);

		for (const response of responses) {
			expectError(response, 401, "INVALID_CREDENTIALS");
			expect(refreshCookieOf(response)).toBeUndefined();
		}
		expect(await refreshTokens().count()).toBe(0);
	});

	it("opens a new session even when the browser still sends the cookie of another one", async () => {
		const ada = await createAda();
		const { token, refreshToken } = await createRefreshToken(ada.id);

		const response = await login().set(
			"Cookie",
			`${REFRESH_COOKIE}=${token}`
		);

		expect(response.status).toBe(200);
		expect(refreshCookieOf(response)?.value).not.toBe(token);
		expect(await refreshTokensOf(ada.id)).toHaveLength(2);
		expect(
			await refreshTokens().findOneByOrFail({ id: refreshToken.id })
		).toMatchObject({ rotatedAt: null });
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
	});

	describe("invalid token", () => {
		it("answers 401 and clears the cookie without a cookie", async () => {
			const response = await api().post(REFRESH_PATH);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(response);
		});

		it.each([
			["an empty cookie", ""],
			["a token that was never issued", generateRefreshToken()]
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
});

describe("POST /v1/auth/refresh with unexpected input", () => {
	describe("several tabs and double clicks", () => {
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
		it("answers 409 to a tab two rotations behind inside the grace window, without closing sessions", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			const first = await refreshRequest(token);
			const second = await refreshRequest(refreshCookieOf(first)?.value);

			const behind = await refreshRequest(token);

			expectError(behind, 409, "REFRESH_TOKEN_ALREADY_ROTATED");
			expect(behind.headers["set-cookie"]).toBeUndefined();
			expect(await refreshTokensOf(user.id)).toHaveLength(3);
			expect(
				(await refreshRequest(refreshCookieOf(second)?.value)).status
			).toBe(200);
		});

		it("rotates both sessions when two devices of the same user refresh at once", async () => {
			const user = await createUser();
			const laptop = await createRefreshToken(user.id);
			const phone = await createRefreshToken(user.id);

			const responses = await Promise.all([
				refreshRequest(laptop.token),
				refreshRequest(phone.token)
			]);

			expect(responses.map(({ status }) => status)).toEqual([200, 200]);
			const stored = await refreshTokensOf(user.id);
			expect(stored).toHaveLength(4);
			expect(stored.filter(({ rotatedAt }) => !rotatedAt)).toHaveLength(
				2
			);
		});

		it("never revives the session when one tab logs out while another refreshes it", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			const otherDevice = await createRefreshToken(user.id);

			const [refresh, logout] = await Promise.all([
				refreshRequest(token),
				logoutRequest(token)
			]);

			expect(logout.status).toBe(204);
			expect([200, 401]).toContain(refresh.status);
			if (refresh.status === 401)
				expectError(refresh, 401, "INVALID_REFRESH_TOKEN");
			expectError(
				await refreshRequest(token),
				401,
				"INVALID_REFRESH_TOKEN"
			);
			expect((await refreshRequest(otherDevice.token)).status).toBe(200);
		});

		it("closes the session a rotation opens while a stolen token comes back after the grace window", async () => {
			const user = await createUser();
			const stolen = await createRefreshToken(user.id, {
				rotatedAt: new Date(Date.now() - REUSE_GRACE_PERIOD_MS - 1_000)
			});
			const current = await createRefreshToken(user.id);

			const [rotation, reuse] = await whileUserRowIsLocked(user.id, [
				() => refreshRequest(current.token),
				() => refreshRequest(stolen.token)
			]);

			expectError(reuse, 401, "INVALID_REFRESH_TOKEN");
			expect([200, 401]).toContain(rotation.status);
			expect(await refreshTokensOf(user.id)).toHaveLength(0);
			if (rotation.status === 200)
				expectError(
					await refreshRequest(refreshCookieOf(rotation)?.value),
					401,
					"INVALID_REFRESH_TOKEN"
				);
			else expectError(rotation, 401, "INVALID_REFRESH_TOKEN");
		});

		it("leaves no usable session when the password changes during a refresh", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			const authorization = bearer(await signAccessToken(user.id));

			const [refresh, change] = await whileUserRowIsLocked(user.id, [
				() => refreshRequest(token),
				() => changePasswordRequest(authorization)
			]);

			expect(change.status).toBe(204);
			expect([200, 401]).toContain(refresh.status);
			const latest =
				refresh.status === 200
					? refreshCookieOf(refresh)?.value
					: token;
			expectError(
				await refreshRequest(latest),
				401,
				"INVALID_REFRESH_TOKEN"
			);
			expect(await refreshTokensOf(user.id)).toHaveLength(0);
		});

		it("leaves no usable session when the admin deactivates the user during a refresh", async () => {
			const admin = await createUser({ isAdmin: true });
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);

			const [refresh, deactivate] = await Promise.all([
				refreshRequest(token),
				api()
					.patch(`${ADMIN_USERS_PATH}/${user.id}/deactivate`)
					.set(
						"Authorization",
						bearer(await signAccessToken(admin.id))
					)
			]);

			expect(deactivate.status).toBe(204);
			expect([200, 401]).toContain(refresh.status);
			const latest =
				refresh.status === 200
					? refreshCookieOf(refresh)?.value
					: token;
			expectError(
				await refreshRequest(latest),
				401,
				"INVALID_REFRESH_TOKEN"
			);
			if (refresh.status === 200)
				expectError(
					await api()
						.get(ME_PATH)
						.set("Authorization", bearer(accessTokenOf(refresh))),
					401,
					"UNAUTHORIZED"
				);
		});
	});

	describe("manipulated cookies and requests", () => {
		it.each(MANIPULATED_REFRESH_TOKENS)(
			"answers 401 and clears the cookie with %s",
			async (_, value) => {
				const user = await createUser();
				await createRefreshToken(user.id);

				const response = await api()
					.post(REFRESH_PATH)
					.set("Cookie", `${REFRESH_COOKIE}=${value}`);

				expectError(response, 401, "INVALID_REFRESH_TOKEN");
				expectClearedCookie(response);
				expect(await refreshTokensOf(user.id)).toHaveLength(1);
			}
		);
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
		it("accepts the token wrapped in double quotes, as cookies allow", async () => {
			const user = await createUser();
			const { token, refreshToken } = await createRefreshToken(user.id);

			const response = await api()
				.post(REFRESH_PATH)
				.set("Cookie", `${REFRESH_COOKIE}="${token}"`);

			expect(response.status).toBe(200);
			expect(
				(await refreshTokens().findOneByOrFail({ id: refreshToken.id }))
					.rotatedAt
			).not.toBeNull();
		});

		it("answers 401 to the token in upper case, without touching the real session", async () => {
			const user = await createUser();
			const { token, refreshToken } = await createRefreshToken(user.id);

			const response = await refreshRequest(token.toUpperCase());

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expect(
				await refreshTokens().findOneByOrFail({ id: refreshToken.id })
			).toMatchObject({ rotatedAt: null });
		});

		it("answers 401 to the token in a cookie whose name changes case", async () => {
			const user = await createUser();
			const { token, refreshToken } = await createRefreshToken(user.id);

			const response = await api()
				.post(REFRESH_PATH)
				.set("Cookie", `Refresh_Token=${token}`);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expect(
				await refreshTokens().findOneByOrFail({ id: refreshToken.id })
			).toMatchObject({ rotatedAt: null });
		});

		it("answers 401 to the token sent in the body or in the query string", async () => {
			const user = await createUser();
			const { token, refreshToken } = await createRefreshToken(user.id);

			const inBody = await api()
				.post(REFRESH_PATH)
				.send({ refresh_token: token, refreshToken: token });
			const inQuery = await api()
				.post(REFRESH_PATH)
				.query({ refresh_token: token });

			expectError(inBody, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(inBody);
			expectError(inQuery, 401, "INVALID_REFRESH_TOKEN");
			expect(
				await refreshTokens().findOneByOrFail({ id: refreshToken.id })
			).toMatchObject({ rotatedAt: null });
		});

		it("answers 400 to broken JSON in the body without rotating the token or touching the cookie", async () => {
			const user = await createUser();
			const { token, refreshToken } = await createRefreshToken(user.id);

			const response = await refreshRequest(token)
				.set("Content-Type", "application/json")
				.send("{");

			expectError(response, 400, "BAD_REQUEST");
			expect(response.headers["set-cookie"]).toBeUndefined();
			expect(
				await refreshTokens().findOneByOrFail({ id: refreshToken.id })
			).toMatchObject({ rotatedAt: null });
		});

		it("answers 415 to a plain text body without rotating the token", async () => {
			const user = await createUser();
			const { token, refreshToken } = await createRefreshToken(user.id);

			const response = await refreshRequest(token)
				.set("Content-Type", "text/plain")
				.send(token);

			expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
			expect(
				await refreshTokens().findOneByOrFail({ id: refreshToken.id })
			).toMatchObject({ rotatedAt: null });
		});

		it("answers 404 to a GET without rotating the token", async () => {
			const user = await createUser();
			const { token, refreshToken } = await createRefreshToken(user.id);

			const response = await api()
				.get(REFRESH_PATH)
				.set("Cookie", `${REFRESH_COOKIE}=${token}`);

			expectError(response, 404, "NOT_FOUND");
			expect(
				await refreshTokens().findOneByOrFail({ id: refreshToken.id })
			).toMatchObject({ rotatedAt: null });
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

		it("answers 401 and deletes the sessions of a user the admin deletes through the admin endpoint", async () => {
			const admin = await createUser({ isAdmin: true });
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			await api()
				.delete(`${ADMIN_USERS_PATH}/${user.id}`)
				.set("Authorization", bearer(await signAccessToken(admin.id)))
				.expect(204);

			const response = await refreshRequest(token);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(response);
			expect(await refreshTokensOf(user.id)).toHaveLength(0);
		});

		it("refreshes again once the admin reactivates the user through the admin endpoint", async () => {
			const admin = await createUser({ isAdmin: true });
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			const authorization = bearer(await signAccessToken(admin.id));
			await api()
				.patch(`${ADMIN_USERS_PATH}/${user.id}/deactivate`)
				.set("Authorization", authorization)
				.expect(204);
			const blocked = await refreshRequest(token);
			await api()
				.patch(`${ADMIN_USERS_PATH}/${user.id}/reactivate`)
				.set("Authorization", authorization)
				.expect(204);

			const response = await refreshRequest(token);

			expectError(blocked, 401, "INVALID_REFRESH_TOKEN");
			expect(response.status).toBe(200);
		});

		it("refreshes an admin whose role was removed, but the new access token no longer opens the admin endpoints", async () => {
			const otherAdmin = await createUser({ isAdmin: true });
			const user = await createUser({ isAdmin: true });
			const { token } = await createRefreshToken(user.id);
			await api()
				.patch(`${ADMIN_USERS_PATH}/${user.id}`)
				.set(
					"Authorization",
					bearer(await signAccessToken(otherAdmin.id))
				)
				.send({ isAdmin: false })
				.expect(200);

			const response = await refreshRequest(token);
			const admin = await api()
				.get(ADMIN_USERS_PATH)
				.set("Authorization", bearer(accessTokenOf(response)));

			expect(response.status).toBe(200);
			expectError(admin, 403, "FORBIDDEN");
		});

		it("answers 401 and closes every session of the user after the user changes the password", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			const otherDevice = await createRefreshToken(user.id);
			await changePasswordRequest(
				bearer(await signAccessToken(user.id))
			).expect(204);

			const response = await refreshRequest(token);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(response);
			expect(await refreshTokensOf(user.id)).toHaveLength(0);
			expectError(
				await refreshRequest(otherDevice.token),
				401,
				"INVALID_REFRESH_TOKEN"
			);
		});

		it("answers 401 and closes every session of the user after the admin resets the password", async () => {
			const admin = await createUser({ isAdmin: true });
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			const otherDevice = await createRefreshToken(user.id);
			await api()
				.post(`${ADMIN_USERS_PATH}/${user.id}/reset-password`)
				.set("Authorization", bearer(await signAccessToken(admin.id)))
				.expect(200);

			const response = await refreshRequest(token);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expectClearedCookie(response);
			expect(await refreshTokensOf(user.id)).toHaveLength(0);
			expectError(
				await refreshRequest(otherDevice.token),
				401,
				"INVALID_REFRESH_TOKEN"
			);
		});

		it("answers 401 to a token rotated moments ago, not the grace window conflict, once the password changed", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id);
			await refreshRequest(token).expect(200);
			await changePasswordRequest(
				bearer(await signAccessToken(user.id))
			).expect(204);

			const response = await refreshRequest(token);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expect(await refreshTokensOf(user.id)).toHaveLength(0);
		});

		it("answers 401 to an expired token after a password change without deleting any session", async () => {
			const user = await createUser();
			const { token } = await createRefreshToken(user.id, {
				expiresAt: new Date(Date.now() - 1_000)
			});
			await createRefreshToken(user.id);
			await changePasswordRequest(
				bearer(await signAccessToken(user.id))
			).expect(204);

			const response = await refreshRequest(token);

			expectError(response, 401, "INVALID_REFRESH_TOKEN");
			expect(await refreshTokensOf(user.id)).toHaveLength(2);
		});

		it("does not close the sessions of other users when one changes the password", async () => {
			const user = await createUser();
			const bystander = await createUser();
			const { token } = await createRefreshToken(user.id);
			const theirs = await createRefreshToken(bystander.id);
			await changePasswordRequest(
				bearer(await signAccessToken(user.id))
			).expect(204);

			await refreshRequest(token);

			expect(await refreshTokensOf(bystander.id)).toHaveLength(1);
			expect((await refreshRequest(theirs.token)).status).toBe(200);
		});

		it("keeps refreshing a session opened after the password change", async () => {
			const user = await createUserWithPassword();
			const { token } = await createRefreshToken(user.id);
			await changePasswordRequest(
				bearer(await signAccessToken(user.id))
			).expect(204);
			await refreshRequest(token);
			const loggedIn = await api()
				.post(LOGIN_PATH)
				.send({ email: user.email, password: NEW_PASSWORD });

			const response = await refreshRequest(
				refreshCookieOf(loggedIn)?.value
			);

			expect(loggedIn.status).toBe(200);
			expect(response.status).toBe(200);
			expect(
				(await refreshRequest(refreshCookieOf(response)?.value)).status
			).toBe(200);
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

describe("POST /v1/auth/logout with unexpected input", () => {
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

	it("answers 204 for a user the admin already deleted", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);
		await usersRepository().delete(user.id);

		const response = await logoutRequest(token);

		expect(response.status).toBe(204);
		expectClearedCookie(response);
	});

	it("does not close any session with only an access token in the header", async () => {
		const user = await createUser();
		await createRefreshToken(user.id);

		const response = await api()
			.post(LOGOUT_PATH)
			.set("Authorization", bearer(await signAccessToken(user.id)));

		expect(response.status).toBe(204);
		expect(await refreshTokensOf(user.id)).toHaveLength(1);
	});

	it("does not close the session when the token travels in the body instead of the cookie", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);

		const response = await api()
			.post(LOGOUT_PATH)
			.send({ refresh_token: token });

		expect(response.status).toBe(204);
		expectClearedCookie(response);
		expect(await refreshTokensOf(user.id)).toHaveLength(1);
	});

	it.each(MANIPULATED_REFRESH_TOKENS)(
		"answers 204 with %s, without touching the real sessions",
		async (_, value) => {
			const user = await createUser();
			await createRefreshToken(user.id);

			const response = await api()
				.post(LOGOUT_PATH)
				.set("Cookie", `${REFRESH_COOKIE}=${value}`);

			expect(response.status).toBe(204);
			expectClearedCookie(response);
			expect(await refreshTokensOf(user.id)).toHaveLength(1);
		}
	);

	it("answers 204 to a token with one character changed, without closing the real session", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);

		const response = await logoutRequest(
			withDifferentFirstCharacter(token)
		);

		expect(response.status).toBe(204);
		expect(await refreshTokensOf(user.id)).toHaveLength(1);
	});

	it("answers 400 to broken JSON in the body and keeps the session open", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);

		const response = await logoutRequest(token)
			.set("Content-Type", "application/json")
			.send("{");

		expectError(response, 400, "BAD_REQUEST");
		expect(await refreshTokensOf(user.id)).toHaveLength(1);
	});

	it("answers 415 to a plain text body and keeps the session open", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);

		const response = await logoutRequest(token)
			.set("Content-Type", "text/plain")
			.send("logout");

		expectError(response, 415, "UNSUPPORTED_MEDIA_TYPE");
		expect(await refreshTokensOf(user.id)).toHaveLength(1);
	});

	it("answers 404 to a GET and keeps the session open", async () => {
		const user = await createUser();
		const { token } = await createRefreshToken(user.id);

		const response = await api()
			.get(LOGOUT_PATH)
			.set("Cookie", `${REFRESH_COOKIE}=${token}`);

		expectError(response, 404, "NOT_FOUND");
		expect(await refreshTokensOf(user.id)).toHaveLength(1);
	});
});

describe("Session journey over HTTP", () => {
	it("logs in, uses the access token, refreshes with the login cookie, uses the new access token and logs out for good", async () => {
		await createAda();

		const loggedIn = await login();
		const profile = await meRequest(accessTokenOf(loggedIn));
		const refreshed = await refreshRequest(
			refreshCookieOf(loggedIn)?.value
		);
		const refreshedProfile = await meRequest(accessTokenOf(refreshed));
		const loggedOut = await logoutRequest(
			refreshCookieOf(refreshed)?.value ?? ""
		);
		const afterLogout = await refreshRequest(
			refreshCookieOf(refreshed)?.value
		);

		expect(loggedIn.status).toBe(200);
		expect(profile.status).toBe(200);
		expect(profile.body).toMatchObject({ email: ADA_EMAIL });
		expect(refreshed.status).toBe(200);
		expect(refreshCookieOf(refreshed)?.value).not.toBe(
			refreshCookieOf(loggedIn)?.value
		);
		expect(refreshedProfile.status).toBe(200);
		expect(refreshedProfile.body).toMatchObject({ email: ADA_EMAIL });
		expect(loggedOut.status).toBe(204);
		expectClearedCookie(loggedOut);
		expectError(afterLogout, 401, "INVALID_REFRESH_TOKEN");
		expectClearedCookie(afterLogout);
	});

	it("answers 401 to the refresh of a user the admin deactivates over HTTP", async () => {
		const ada = await createAda();
		await createJourneyAdmin();
		const adminAuthorization = bearer(
			accessTokenOf(await loginAs(JOURNEY_ADMIN_EMAIL))
		);
		const loggedIn = await login();

		const deactivated = await api()
			.patch(`${ADMIN_USERS_PATH}/${ada.id}/deactivate`)
			.set("Authorization", adminAuthorization);
		const response = await refreshRequest(refreshCookieOf(loggedIn)?.value);

		expect(deactivated.status).toBe(204);
		expectError(response, 401, "INVALID_REFRESH_TOKEN");
	});

	it("refreshes again with the same cookie once the admin reactivates the user over HTTP before it expires", async () => {
		const ada = await createAda();
		await createJourneyAdmin();
		const adminAuthorization = bearer(
			accessTokenOf(await loginAs(JOURNEY_ADMIN_EMAIL))
		);
		const loggedIn = await login();
		const token = refreshCookieOf(loggedIn)?.value;
		await api()
			.patch(`${ADMIN_USERS_PATH}/${ada.id}/deactivate`)
			.set("Authorization", adminAuthorization)
			.expect(204);
		const blocked = await refreshRequest(token);

		const reactivated = await api()
			.patch(`${ADMIN_USERS_PATH}/${ada.id}/reactivate`)
			.set("Authorization", adminAuthorization);
		const response = await refreshRequest(token);
		const profile = await meRequest(accessTokenOf(response));

		expectError(blocked, 401, "INVALID_REFRESH_TOKEN");
		expect(reactivated.status).toBe(204);
		expect(response.status).toBe(200);
		expect(profile.status).toBe(200);
		expect(profile.body).toMatchObject({ email: ADA_EMAIL });
	});

	it("logs in, changes the password, finds the old access token and the old cookie closed, and logs in again with the new password", async () => {
		const ada = await createAda();
		const loggedIn = await login();
		await waitForTheSecondAfterIssue(accessTokenOf(loggedIn));

		const changed = await changePasswordRequest(
			bearer(accessTokenOf(loggedIn))
		);
		const oldProfile = await meRequest(accessTokenOf(loggedIn));
		const oldRefresh = await refreshRequest(
			refreshCookieOf(loggedIn)?.value
		);
		const loggedInAgain = await api()
			.post(LOGIN_PATH)
			.send({ email: ADA_EMAIL, password: NEW_PASSWORD });
		const newProfile = await meRequest(accessTokenOf(loggedInAgain));
		const newRefresh = await refreshRequest(
			refreshCookieOf(loggedInAgain)?.value
		);

		expect(changed.status).toBe(204);
		expectError(oldProfile, 401, "UNAUTHORIZED");
		expectError(oldRefresh, 401, "INVALID_REFRESH_TOKEN");
		expectClearedCookie(oldRefresh);
		expect(loggedInAgain.status).toBe(200);
		expect(newProfile.status).toBe(200);
		expect(newProfile.body).toMatchObject({ email: ADA_EMAIL });
		expect(newRefresh.status).toBe(200);
		expect(await refreshTokensOf(ada.id)).toHaveLength(2);
	});

	it("logs in, has the password reset by the admin, finds the old access token and the old cookie closed, and logs in again with the generated password", async () => {
		const ada = await createAda();
		await createJourneyAdmin();
		const adminAuthorization = bearer(
			accessTokenOf(await loginAs(JOURNEY_ADMIN_EMAIL))
		);
		const loggedIn = await login();
		await waitForTheSecondAfterIssue(accessTokenOf(loggedIn));

		const reset = await api()
			.post(`${ADMIN_USERS_PATH}/${ada.id}/reset-password`)
			.set("Authorization", adminAuthorization);
		const oldProfile = await meRequest(accessTokenOf(loggedIn));
		const oldRefresh = await refreshRequest(
			refreshCookieOf(loggedIn)?.value
		);
		const loggedInAgain = await api()
			.post(LOGIN_PATH)
			.send({
				email: ADA_EMAIL,
				password: (reset.body as { password: string }).password
			});
		const newProfile = await meRequest(accessTokenOf(loggedInAgain));
		const newRefresh = await refreshRequest(
			refreshCookieOf(loggedInAgain)?.value
		);
		const adminProfile = await api()
			.get(ME_PATH)
			.set("Authorization", adminAuthorization);

		expect(reset.status).toBe(200);
		expectError(oldProfile, 401, "UNAUTHORIZED");
		expectError(oldRefresh, 401, "INVALID_REFRESH_TOKEN");
		expect(loggedInAgain.status).toBe(200);
		expect(newProfile.status).toBe(200);
		expect(newRefresh.status).toBe(200);
		expect(await refreshTokensOf(ada.id)).toHaveLength(2);
		expect(adminProfile.status).toBe(200);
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

function changePasswordRequest(authorization: string): Test {
	return api()
		.patch(PASSWORD_PATH)
		.set("Authorization", authorization)
		.send({ password: NEW_PASSWORD });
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

async function createJourneyAdmin(): Promise<User> {
	return await createUserWithPassword(DEFAULT_PASSWORD, {
		name: "Grace Hopper",
		email: JOURNEY_ADMIN_EMAIL,
		isAdmin: true
	});
}

function loginAs(email: string): Test {
	return api().post(LOGIN_PATH).send({ email, password: DEFAULT_PASSWORD });
}

function meRequest(accessToken: string): Test {
	return api().get(ME_PATH).set("Authorization", bearer(accessToken));
}

async function waitForTheSecondAfterIssue(accessToken: string): Promise<void> {
	const { iat } = testApp()
		.get(JwtService)
		.decode<{ iat: number }>(accessToken);
	const nextSecond = (iat + 1) * MS_PER_SECOND;

	await new Promise(resolve =>
		setTimeout(resolve, Math.max(0, nextSecond - Date.now()))
	);
}

async function whileUserRowIsLocked(
	userId: string,
	sends: (() => Test)[]
): Promise<Response[]> {
	const runner = testApp().get(DataSource).createQueryRunner();
	await runner.connect();
	try {
		await runner.startTransaction();
		await runner.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [
			userId
		]);
		const pending: Promise<Response>[] = [];
		for (const send of sends) {
			pending.push(send().then(response => response));
			await waitUntilRequestsWaitForALock(pending.length);
		}
		await runner.commitTransaction();

		return await Promise.all(pending);
	} finally {
		if (runner.isTransactionActive) await runner.rollbackTransaction();
		await runner.release();
	}
}

async function waitUntilRequestsWaitForALock(requests: number): Promise<void> {
	for (let attempt = 0; attempt < LOCK_WAIT_ATTEMPTS; attempt++) {
		const [{ waiting }] = await testApp()
			.get(DataSource)
			.query<{ waiting: number }[]>(
				"SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
			);
		if (waiting >= requests) return;
		await new Promise(resolve =>
			setTimeout(resolve, LOCK_POLL_INTERVAL_MS)
		);
	}

	throw new Error(
		`Fewer than ${requests} requests waited for the locked row`
	);
}
