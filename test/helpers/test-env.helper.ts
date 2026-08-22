import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const LOCAL_TEST_ENV_FILE = ".env.test.local";

const TEST_ENV: Record<string, string> = {
	NODE_ENV: "test",
	DB_HOST: "localhost",
	DB_PORT: "5433",
	DB_USERNAME: "root",
	DB_PASSWORD: "toor",
	DB_DATABASE: "arqueo_test",
	JWT_ACCESS_SECRET: "arqueo-e2e-access-secret",
	JWT_ACCESS_EXPIRES_IN: "1h",
	REFRESH_TOKEN_EXPIRES_IN_DAYS: "7",
	CORS_ORIGINS: ""
};

function localTestEnv(): Record<string, string> {
	if (!existsSync(LOCAL_TEST_ENV_FILE)) return {};

	return parseEnv(readFileSync(LOCAL_TEST_ENV_FILE, "utf8")) as Record<
		string,
		string
	>;
}

export function applyTestEnv(): void {
	Object.assign(process.env, TEST_ENV, localTestEnv());
}
