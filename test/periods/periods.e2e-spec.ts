import { api, useTestApp } from "../helpers/app.helper";
import { createUserWithSession } from "../helpers/auth.helper";
import { createPeriod } from "../helpers/factories.helper";
import { expectError } from "../helpers/http.helper";

const PERIODS_PATH = "/api/v1/periods";

useTestApp();

describe("GET /api/v1/periods", () => {
	it("rejects a request without a session", async () => {
		const response = await api().get(PERIODS_PATH);

		expectError(response, 401);
	});

	it("lists only the periods of the current user, in order", async () => {
		const { user, authorization } = await createUserWithSession();
		const { user: otherUser } = await createUserWithSession();
		await createPeriod(user.id, 2026, 9);
		await createPeriod(user.id, 2025, 12);
		await createPeriod(otherUser.id, 2026, 1);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([
			{ id: expect.any(String) as string, year: 2025, month: 12 },
			{ id: expect.any(String) as string, year: 2026, month: 9 }
		]);
	});
});
