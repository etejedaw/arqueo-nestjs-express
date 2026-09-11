import authConfig, {
	sessionsConfig
} from "../../../src/common/config/auth.config";

const DEFAULT_ACCESS_SECRET = "arqueo-dev-access-secret";
const MS_PER_DAY = 86_400_000;

describe("authConfig", () => {
	const originalEnv = process.env;

	beforeEach(() => {
		process.env = {};
	});

	afterEach(() => {
		process.env = originalEnv;
	});

	it("falls back to the development secret and a fifteen minutes access token", () => {
		expect(authConfig()).toEqual({
			secret: DEFAULT_ACCESS_SECRET,
			signOptions: { expiresIn: "15m" }
		});
	});

	it("takes the secret and the expiration from the environment", () => {
		process.env.JWT_ACCESS_SECRET = "a real secret";
		process.env.JWT_ACCESS_EXPIRES_IN = "2h";

		expect(authConfig()).toEqual({
			secret: "a real secret",
			signOptions: { expiresIn: "2h" }
		});
	});

	it("accepts an expiration in plain seconds", () => {
		process.env.JWT_ACCESS_EXPIRES_IN = "900";

		expect(authConfig().signOptions?.expiresIn).toBe("900");
	});

	it("throws when the expiration is not a duration", () => {
		process.env.JWT_ACCESS_EXPIRES_IN = "quince minutos";

		expect(() => authConfig()).toThrow("Invalid auth env config");
	});

	it("throws when the expiration has an unknown unit", () => {
		process.env.JWT_ACCESS_EXPIRES_IN = "15months";

		expect(() => authConfig()).toThrow("Invalid auth env config");
	});

	it("falls back to the development secret in test", () => {
		process.env.NODE_ENV = "test";

		expect(authConfig().secret).toBe(DEFAULT_ACCESS_SECRET);
	});

	it("takes a private secret in prod", () => {
		process.env.NODE_ENV = "prod";
		process.env.JWT_ACCESS_SECRET = "a real secret";

		expect(authConfig().secret).toBe("a real secret");
	});

	it("throws in prod when the secret is not defined", () => {
		process.env.NODE_ENV = "prod";

		expect(() => authConfig()).toThrow(
			"JWT_ACCESS_SECRET must be set to a private value when NODE_ENV is prod"
		);
	});

	it("throws in prod when the secret is the default one", () => {
		process.env.NODE_ENV = "prod";
		process.env.JWT_ACCESS_SECRET = DEFAULT_ACCESS_SECRET;

		expect(() => authConfig()).toThrow(
			"JWT_ACCESS_SECRET must be set to a private value when NODE_ENV is prod"
		);
	});

	it("throws when the secret is defined but empty", () => {
		process.env.JWT_ACCESS_SECRET = "";

		expect(() => authConfig()).toThrow("Invalid auth env config");
	});
});

describe("sessionsConfig", () => {
	const originalEnv = process.env;

	beforeEach(() => {
		process.env = {};
	});

	afterEach(() => {
		process.env = originalEnv;
	});

	it("falls back to a seven days refresh token", () => {
		expect(sessionsConfig()).toEqual({
			refreshTokenLifetimeMs: 7 * MS_PER_DAY
		});
	});

	it("takes the refresh token lifetime in days from the environment", () => {
		process.env.REFRESH_TOKEN_EXPIRES_IN_DAYS = "30";

		expect(sessionsConfig()).toEqual({
			refreshTokenLifetimeMs: 30 * MS_PER_DAY
		});
	});

	it.each(["0", "-1", "1.5", "siete", "7d", ""])(
		"throws when the refresh token lifetime is %p",
		days => {
			process.env.REFRESH_TOKEN_EXPIRES_IN_DAYS = days;

			expect(() => sessionsConfig()).toThrow(
				"Invalid sessions env config"
			);
		}
	);
});
