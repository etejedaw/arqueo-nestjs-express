import { INestApplication, Logger } from "@nestjs/common";
import request, { Response } from "supertest";
import { App } from "supertest/types";
import { DataSource, DataSourceOptions } from "typeorm";

import { InitialAdminService } from "../../src/admin/initial-admin.service";
import databaseConfig from "../../src/common/config/database.config";
import { User } from "../../src/users/entities/user.entity";
import { createTestApp } from "../helpers/app.helper";
import { bearer } from "../helpers/auth.helper";
import { keysOf } from "../helpers/http.helper";

const LOGIN_PATH = "/v1/auth/login";
const REFRESH_PATH = "/v1/auth/refresh";
const ADMIN_USERS_PATH = "/v1/admin/users";
const REFRESH_COOKIE = "refresh_token";
const PASSWORD_PATTERN = /^[0-9a-f]{8}$/;
const INITIAL_ADMIN_LOG =
	/^No active admin found\. Created (\S+) with password (\S+)\. Change it after logging in\.$/;
const MIGRATIONS_TABLE = "migrations";

describe("Initial admin on the first start", () => {
	let warn: jest.SpyInstance;
	let app: INestApplication<App> | undefined;
	let loggedPassword: string;

	beforeAll(async () => {
		await emptyDatabase();
		warn = jest.spyOn(Logger.prototype, "warn").mockImplementation();
		app = await createTestApp();
		[[, loggedPassword]] = initialAdminLogs(warn);
	});

	afterAll(async () => {
		await app?.close();
		jest.restoreAllMocks();
	});

	function http() {
		if (!app) throw new Error("The app did not start");

		return request(app.getHttpServer());
	}

	async function loginAsInitialAdmin(): Promise<Response> {
		return await http().post(LOGIN_PATH).send({
			email: InitialAdminService.EMAIL,
			password: loggedPassword
		});
	}

	it("creates a single active admin and logs its email and password once", async () => {
		const users = await usersOf(app);

		expect(initialAdminLogs(warn)).toEqual([
			[InitialAdminService.EMAIL, expect.stringMatching(PASSWORD_PATTERN)]
		]);
		expect(users).toHaveLength(1);
		expect(users[0]).toMatchObject({
			name: InitialAdminService.NAME,
			email: InitialAdminService.EMAIL,
			isAdmin: true,
			deletedAt: null
		});
		expect(users[0].password).not.toContain(loggedPassword);
	});

	it("logs in with the logged password and hands out the refresh_token cookie", async () => {
		const response = await loginAsInitialAdmin();

		expect(response.status).toBe(200);
		expect(keysOf(response.body)).toEqual(["accessToken"]);
		expect(refreshTokenOf(response)).toMatch(/^[A-Za-z0-9_-]+$/);
	});

	it("refreshes the session with the cookie of that login", async () => {
		const loginResponse = await loginAsInitialAdmin();

		const response = await http()
			.post(REFRESH_PATH)
			.set(
				"Cookie",
				`${REFRESH_COOKIE}=${refreshTokenOf(loginResponse)}`
			);

		expect(response.status).toBe(200);
		expect(keysOf(response.body)).toEqual(["accessToken"]);
		expect(refreshTokenOf(response)).not.toBe(
			refreshTokenOf(loginResponse)
		);
	});

	it("operates /v1/admin/users with the access token of the refreshed session", async () => {
		const loginResponse = await loginAsInitialAdmin();
		const refreshed = await http()
			.post(REFRESH_PATH)
			.set(
				"Cookie",
				`${REFRESH_COOKIE}=${refreshTokenOf(loginResponse)}`
			);
		const authorization = bearer(accessTokenOf(refreshed));

		const created = await http()
			.post(ADMIN_USERS_PATH)
			.set("Authorization", authorization)
			.send({
				name: "Ada Lovelace",
				email: "ada@arqueo.test",
				isAdmin: false
			});
		const { id, password } = created.body as {
			id: string;
			password: string;
		};
		const listed = await http()
			.get(ADMIN_USERS_PATH)
			.set("Authorization", authorization);
		const deactivated = await http()
			.patch(`${ADMIN_USERS_PATH}/${id}/deactivate`)
			.set("Authorization", authorization);
		const reactivated = await http()
			.patch(`${ADMIN_USERS_PATH}/${id}/reactivate`)
			.set("Authorization", authorization);
		const userLogin = await http()
			.post(LOGIN_PATH)
			.send({ email: "ada@arqueo.test", password });
		const deleted = await http()
			.delete(`${ADMIN_USERS_PATH}/${id}`)
			.set("Authorization", authorization);

		expect(created.status).toBe(201);
		expect(listed.status).toBe(200);
		expect(emailsOf(listed)).toEqual(
			expect.arrayContaining([
				InitialAdminService.EMAIL,
				"ada@arqueo.test"
			])
		);
		expect(deactivated.status).toBe(204);
		expect(reactivated.status).toBe(204);
		expect(userLogin.status).toBe(200);
		expect(deleted.status).toBe(204);
	});

	it("creates no other admin and logs no password when it starts again", async () => {
		const [initialAdmin] = await usersOf(app);
		await app?.close();
		app = undefined;
		warn.mockClear();

		app = await createTestApp();

		const users = await usersOf(app);
		expect(initialAdminLogs(warn)).toEqual([]);
		expect(users.map(({ id }) => id)).toEqual([initialAdmin.id]);
		expect(users[0]).toMatchObject({ isAdmin: true, deletedAt: null });
	});

	it("keeps the logged password working after the restart", async () => {
		const response = await loginAsInitialAdmin();

		expect(response.status).toBe(200);
	});
});

async function emptyDatabase(): Promise<void> {
	const dataSource = new DataSource(databaseConfig() as DataSourceOptions);
	await dataSource.initialize();
	try {
		const tables = await dataSource.query<{ tablename: string }[]>(
			`SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> $1`,
			[MIGRATIONS_TABLE]
		);
		await dataSource.query(
			`TRUNCATE TABLE ${tables.map(({ tablename }) => `"${tablename}"`).join(", ")} CASCADE`
		);
	} finally {
		await dataSource.destroy();
	}
}

async function usersOf(
	app: INestApplication<App> | undefined
): Promise<User[]> {
	if (!app) throw new Error("The app did not start");

	return await app
		.get(DataSource)
		.getRepository(User)
		.find({ withDeleted: true, order: { createdAt: "ASC", id: "ASC" } });
}

function initialAdminLogs(warn: jest.SpyInstance): [string, string][] {
	return warn.mock.calls.flatMap(([message]: unknown[]) => {
		const match = INITIAL_ADMIN_LOG.exec(String(message));

		return match ? [[match[1], match[2]]] : [];
	});
}

function refreshTokenOf(response: Response): string {
	const header = response.headers["set-cookie"] as unknown;
	const cookies = Array.isArray(header) ? (header as string[]) : [];
	const cookie = cookies.find(raw => raw.startsWith(`${REFRESH_COOKIE}=`));

	return cookie?.split(";")[0].slice(REFRESH_COOKIE.length + 1) ?? "";
}

function accessTokenOf(response: Response): string {
	return (response.body as { accessToken: string }).accessToken;
}

function emailsOf(response: Response): string[] {
	return (response.body as { email: string }[]).map(({ email }) => email);
}
