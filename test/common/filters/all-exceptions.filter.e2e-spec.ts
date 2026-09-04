import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { getStorageToken, ThrottlerStorage } from "@nestjs/throttler";
import request from "supertest";
import { App } from "supertest/types";

import { AppModule } from "../../../src/app.module";
import { configureApp } from "../../../src/app.setup";
import { PeriodsService } from "../../../src/periods/periods.service";
import { api, useTestApp } from "../../helpers/app.helper";
import { createUserWithSession } from "../../helpers/auth.helper";
import { expectError } from "../../helpers/http.helper";

const PERIODS_PATH = "/v1/periods";
const ADMIN_USERS_PATH = "/v1/admin/users";
const LOGIN_PATH = "/v1/auth/login";

const blockingThrottlerStorage: ThrottlerStorage = {
	increment: () =>
		Promise.resolve({
			totalHits: 101,
			timeToExpire: 60,
			isBlocked: true,
			timeToBlockExpire: 60
		})
};

useTestApp();

afterEach(() => {
	jest.restoreAllMocks();
});

describe("error responses of the whole API", () => {
	it("answers 401 without a session with the Spanish message", async () => {
		const response = await api().get(PERIODS_PATH);

		expect(response.status).toBe(401);
		expect(response.body).toEqual({
			statusCode: 401,
			code: "UNAUTHORIZED",
			message:
				"Your session has expired or is invalid. Please log in again"
		});
	});

	it("answers 403 to a role without the permission", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(ADMIN_USERS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(403);
		expect(response.body).toEqual({
			statusCode: 403,
			code: "FORBIDDEN",
			message: "You do not have permission to perform this action"
		});
	});

	it("answers 404 for a route that does not exist", async () => {
		const response = await api().get("/v1/no-existe");

		expect(response.status).toBe(404);
		expect(response.body).toEqual({
			statusCode: 404,
			code: "NOT_FOUND",
			message: "The requested resource was not found"
		});
	});

	it.each(["/api/v1/periods", "/periods", "/v2/periods"])(
		"answers 404 for %s, outside /v1",
		async path => {
			const { authorization } = await createUserWithSession();

			const response = await api()
				.get(path)
				.set("Authorization", authorization);

			expectError(response, 404, "NOT_FOUND");
		}
	);

	it("answers 400 for broken JSON without the parser message", async () => {
		const response = await api()
			.post(LOGIN_PATH)
			.set("Content-Type", "application/json")
			.send('{"email": "ada@arqueo.local", "password": ');

		expect(response.status).toBe(400);
		expect(response.body).toEqual({
			statusCode: 400,
			code: "BAD_REQUEST",
			message: "The request is not valid"
		});
	});

	it.each(["0x9", "9e0", "abc"])(
		"answers 400 for the route param %s without the pipe message",
		async month => {
			const { authorization } = await createUserWithSession();

			const response = await api()
				.get(`${PERIODS_PATH}/2026/${month}`)
				.set("Authorization", authorization);

			expect(response.status).toBe(400);
			expect(response.body).toEqual({
				statusCode: 400,
				code: "BAD_REQUEST",
				message: "The request is not valid"
			});
		}
	);

	it("answers 400 for an id that is not a UUID", async () => {
		const { authorization } = await createUserWithSession({
			isAdmin: true
		});

		const response = await api()
			.get(`${ADMIN_USERS_PATH}/abc`)
			.set("Authorization", authorization);

		expectError(response, 400, "BAD_REQUEST");
	});

	it("answers a domain error with its code and message", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get(`${PERIODS_PATH}/2026/9`)
			.set("Authorization", authorization);

		expect(response.status).toBe(404);
		expect(response.body).toEqual({
			statusCode: 404,
			code: "PERIOD_NOT_FOUND",
			message: "The month does not exist"
		});
	});

	it("answers 500 without exposing the message of an unexpected error", async () => {
		const { authorization } = await createUserWithSession();
		jest.spyOn(PeriodsService.prototype, "findAll").mockRejectedValue(
			new Error("connection to 10.0.0.5 refused")
		);

		const response = await api()
			.get(PERIODS_PATH)
			.set("Authorization", authorization);

		expect(response.status).toBe(500);
		expect(response.body).toEqual({
			statusCode: 500,
			code: "INTERNAL_ERROR",
			message: "An unexpected error occurred. Please try again later"
		});
		expect(JSON.stringify(response.body)).not.toContain("10.0.0.5");
	});
});

describe("error response of the request limit", () => {
	let app: INestApplication<App>;

	beforeAll(async () => {
		const moduleRef = await Test.createTestingModule({
			imports: [AppModule]
		})
			.overrideProvider(getStorageToken())
			.useValue(blockingThrottlerStorage)
			.compile();
		app = moduleRef.createNestApplication<INestApplication<App>>({
			logger: false
		});
		configureApp(app);
		await app.init();
	});

	afterAll(async () => {
		await app.close();
	});

	it("answers 429 with the Spanish message", async () => {
		const response = await request(app.getHttpServer())
			.post(LOGIN_PATH)
			.send({ email: "ada@arqueo.local", password: "9f3a0c7e" });

		expect(response.status).toBe(429);
		expect(response.body).toEqual({
			statusCode: 429,
			code: "TOO_MANY_REQUESTS",
			message: "Too many attempts. Wait a moment and try again"
		});
	});
});
