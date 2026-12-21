import databaseConfig from "../../../src/common/config/database.config";
import { CreateUsersTable1789444724360 } from "../../../src/database/migrations/1789444724360-CreateUsersTable";
import { CreateBudgetTables1797805436196 } from "../../../src/database/migrations/1797805436196-CreateBudgetTables";
import { CreateRefreshTokensTable1797818558903 } from "../../../src/database/migrations/1797818558903-CreateRefreshTokensTable";
import { AddPasswordChangedAtToUsers1797882748188 } from "../../../src/database/migrations/1797882748188-AddPasswordChangedAtToUsers";
import { AddRecurringByDefaultToSections1798232054744 } from "../../../src/database/migrations/1798232054744-AddRecurringByDefaultToSections";
import { CreateTransactionSeries1798232426526 } from "../../../src/database/migrations/1798232426526-CreateTransactionSeries";
import { AddContacts1798275353673 } from "../../../src/database/migrations/1798275353673-AddContacts";
import { SnakeNamingStrategy } from "../../../src/database/snake-naming.strategy";

describe("databaseConfig", () => {
	const originalEnv = process.env;

	beforeEach(() => {
		process.env = {};
	});

	afterEach(() => {
		process.env = originalEnv;
	});

	it("falls back to the local development database", () => {
		expect(databaseConfig()).toMatchObject({
			type: "postgres",
			host: "localhost",
			port: 5432,
			username: "root",
			password: "toor",
			database: "arqueo"
		});
	});

	it("takes the connection from the environment", () => {
		process.env.DB_HOST = "postgres.internal";
		process.env.DB_PORT = "6543";
		process.env.DB_USERNAME = "arqueo";
		process.env.DB_PASSWORD = "a real password";
		process.env.DB_DATABASE = "arqueo_prod";

		expect(databaseConfig()).toMatchObject({
			host: "postgres.internal",
			port: 6543,
			username: "arqueo",
			password: "a real password",
			database: "arqueo_prod"
		});
	});

	it.each(["not-a-port", "0", "-5432", "54.32"])(
		"throws when the port is %s",
		port => {
			process.env.DB_PORT = port;

			expect(() => databaseConfig()).toThrow(
				"Invalid database env config"
			);
		}
	);

	it.each(["DB_HOST", "DB_USERNAME", "DB_PASSWORD", "DB_DATABASE"])(
		"throws when %s is defined but empty",
		name => {
			process.env[name] = "";

			expect(() => databaseConfig()).toThrow(
				"Invalid database env config"
			);
		}
	);

	it("changes the schema only through migrations, applied on startup", () => {
		expect(databaseConfig()).toMatchObject({
			synchronize: false,
			migrationsRun: true
		});
	});

	it("logs the migrations it applies on startup", () => {
		expect(databaseConfig().logging).toEqual(["schema"]);
	});

	it("registers the migrations in order", () => {
		expect(databaseConfig().migrations).toEqual([
			CreateUsersTable1789444724360,
			CreateBudgetTables1797805436196,
			CreateRefreshTokensTable1797818558903,
			AddPasswordChangedAtToUsers1797882748188,
			AddRecurringByDefaultToSections1798232054744,
			CreateTransactionSeries1798232426526,
			AddContacts1798275353673
		]);
	});

	it("parses bigint columns as numbers", () => {
		expect(databaseConfig()).toMatchObject({ parseInt8: true });
	});

	it("names tables, columns and constraints in snake case", () => {
		expect(databaseConfig().namingStrategy).toBeInstanceOf(
			SnakeNamingStrategy
		);
	});

	it("generates uuids with pgcrypto and loads the entities of each module", () => {
		expect(databaseConfig()).toMatchObject({
			uuidExtension: "pgcrypto",
			autoLoadEntities: true
		});
	});
});
