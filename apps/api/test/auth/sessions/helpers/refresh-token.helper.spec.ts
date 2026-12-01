import {
	generateRefreshToken,
	hashRefreshToken,
	isExpired,
	isIssuedBeforePasswordChange,
	isWithinReuseGracePeriod,
	refreshTokenExpiresAt
} from "../../../../src/auth/sessions/helpers/refresh-token.helper";
import { REUSE_GRACE_PERIOD_MS } from "../../../../src/auth/sessions/sessions.constants";

const ISSUED_AT = new Date("2026-09-01T12:00:00.000Z");
const SEVEN_DAYS_MS = 7 * 86_400_000;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;

function after(date: Date, ms: number): Date {
	return new Date(date.getTime() + ms);
}

describe("generateRefreshToken", () => {
	it("returns 64 random bytes encoded as base64url", () => {
		const token = generateRefreshToken();

		expect(token).toMatch(BASE64URL);
		expect(Buffer.from(token, "base64url")).toHaveLength(64);
	});

	it("returns a different token each time", () => {
		expect(generateRefreshToken()).not.toBe(generateRefreshToken());
	});
});

describe("hashRefreshToken", () => {
	it("returns the sha256 of the token in hex", () => {
		expect(hashRefreshToken("abc")).toBe(
			"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
		);
	});

	it("returns the same hash for the same token", () => {
		expect(hashRefreshToken("token")).toBe(hashRefreshToken("token"));
	});

	it("returns different hashes for tokens that differ in one character", () => {
		expect(hashRefreshToken("tokenA")).not.toBe(hashRefreshToken("tokenB"));
	});

	it("hashes any token to 64 hex characters", () => {
		expect(hashRefreshToken(generateRefreshToken())).toMatch(SHA256_HEX);
		expect(hashRefreshToken("")).toMatch(SHA256_HEX);
	});
});

describe("refreshTokenExpiresAt", () => {
	it("adds the whole lifetime to the issue date", () => {
		expect(refreshTokenExpiresAt(ISSUED_AT, SEVEN_DAYS_MS)).toEqual(
			new Date("2026-09-08T12:00:00.000Z")
		);
	});

	it("does not change the issue date", () => {
		const issuedAt = new Date(ISSUED_AT);

		refreshTokenExpiresAt(issuedAt, SEVEN_DAYS_MS);

		expect(issuedAt).toEqual(ISSUED_AT);
	});
});

describe("isExpired", () => {
	const expiresAt = after(ISSUED_AT, SEVEN_DAYS_MS);

	it("is false before the expiration", () => {
		expect(isExpired(expiresAt, after(expiresAt, -1))).toBe(false);
	});

	it("is true at the exact expiration", () => {
		expect(isExpired(expiresAt, expiresAt)).toBe(true);
	});

	it("is true after the expiration", () => {
		expect(isExpired(expiresAt, after(expiresAt, 1))).toBe(true);
	});
});

describe("isWithinReuseGracePeriod", () => {
	it("is a thirty seconds window", () => {
		expect(REUSE_GRACE_PERIOD_MS).toBe(30_000);
	});

	it("is true right after the rotation", () => {
		expect(isWithinReuseGracePeriod(ISSUED_AT, ISSUED_AT)).toBe(true);
	});

	it("is true at the last millisecond of the window", () => {
		expect(
			isWithinReuseGracePeriod(
				ISSUED_AT,
				after(ISSUED_AT, REUSE_GRACE_PERIOD_MS)
			)
		).toBe(true);
	});

	it("is false once the window is over", () => {
		expect(
			isWithinReuseGracePeriod(
				ISSUED_AT,
				after(ISSUED_AT, REUSE_GRACE_PERIOD_MS + 1)
			)
		).toBe(false);
	});
});

describe("isIssuedBeforePasswordChange", () => {
	it("is false when the password never changed", () => {
		expect(isIssuedBeforePasswordChange(ISSUED_AT, null)).toBe(false);
	});

	it("is true for a token created before the change", () => {
		expect(
			isIssuedBeforePasswordChange(ISSUED_AT, after(ISSUED_AT, 1))
		).toBe(true);
	});

	it("is true for a token created in the same millisecond as the change, since the database keeps microseconds the date drops", () => {
		expect(isIssuedBeforePasswordChange(ISSUED_AT, ISSUED_AT)).toBe(true);
	});

	it("is false for a token created after the change", () => {
		expect(
			isIssuedBeforePasswordChange(after(ISSUED_AT, 1), ISSUED_AT)
		).toBe(false);
	});
});
