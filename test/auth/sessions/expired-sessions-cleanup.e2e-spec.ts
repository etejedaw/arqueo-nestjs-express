import { DataSource } from "typeorm";

import { RefreshToken } from "../../../src/auth/sessions/entities/refresh-token.entity";
import { ExpiredSessionsCleanupService } from "../../../src/auth/sessions/expired-sessions-cleanup.service";
import { hashRefreshToken } from "../../../src/auth/sessions/helpers/refresh-token.helper";
import { testApp, useTestApp } from "../../helpers/app.helper";
import { createUser } from "../../helpers/factories.helper";

const ONE_DAY_MS = 86_400_000;
const JUST_EXPIRED_MS = 30_000;

useTestApp();

describe("ExpiredSessionsCleanupService", () => {
	it("deletes the refresh tokens expired for over a minute and keeps the rest, rotated or not", async () => {
		const user = await createUser();
		const now = Date.now();
		const expired = await insertRefreshToken(user.id, "expired", {
			expiresAt: new Date(now - ONE_DAY_MS)
		});
		const justExpired = await insertRefreshToken(user.id, "just-expired", {
			expiresAt: new Date(now - JUST_EXPIRED_MS)
		});
		const valid = await insertRefreshToken(user.id, "valid", {
			expiresAt: new Date(now + ONE_DAY_MS)
		});
		const rotatedButValid = await insertRefreshToken(
			user.id,
			"rotated-but-valid",
			{
				expiresAt: new Date(now + ONE_DAY_MS),
				rotatedAt: new Date(now - 1_000)
			}
		);

		await testApp()
			.get(ExpiredSessionsCleanupService)
			.deleteExpiredRefreshTokens();

		const remainingIds = (await refreshTokens().find()).map(({ id }) => id);
		expect(remainingIds.sort()).toEqual(
			[valid.id, rotatedButValid.id, justExpired.id].sort()
		);
		expect(remainingIds).not.toContain(expired.id);
	});
});

function refreshTokens() {
	return testApp().get(DataSource).getRepository(RefreshToken);
}

async function insertRefreshToken(
	userId: string,
	label: string,
	overrides: Partial<RefreshToken>
): Promise<RefreshToken> {
	return await refreshTokens().save(
		refreshTokens().create({
			userId,
			tokenHash: hashRefreshToken(label),
			rotatedAt: null,
			...overrides
		})
	);
}
