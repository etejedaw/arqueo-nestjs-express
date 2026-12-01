import { createHash, randomBytes } from "node:crypto";

import {
	REFRESH_TOKEN_BYTES,
	REUSE_GRACE_PERIOD_MS
} from "../sessions.constants";

export function generateRefreshToken(): string {
	return randomBytes(REFRESH_TOKEN_BYTES).toString("base64url");
}

export function hashRefreshToken(refreshToken: string): string {
	return createHash("sha256").update(refreshToken).digest("hex");
}

export function refreshTokenExpiresAt(
	issuedAt: Date,
	lifetimeMs: number
): Date {
	return new Date(issuedAt.getTime() + lifetimeMs);
}

export function isExpired(expiresAt: Date, now: Date): boolean {
	return expiresAt.getTime() <= now.getTime();
}

export function isWithinReuseGracePeriod(rotatedAt: Date, now: Date): boolean {
	return now.getTime() - rotatedAt.getTime() <= REUSE_GRACE_PERIOD_MS;
}

export function isIssuedBeforePasswordChange(
	createdAt: Date,
	passwordChangedAt: Date | null
): boolean {
	if (!passwordChangedAt) return false;

	return createdAt.getTime() <= passwordChangedAt.getTime();
}
