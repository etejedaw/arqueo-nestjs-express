import { DataSource } from "typeorm";

import { migrations } from "../../src/database/migrations";
import { testApp, useTestApp } from "../helpers/app.helper";

const MIGRATIONS_TABLE = "migrations";

useTestApp();

describe("Database migrations", () => {
	it("leave the schema the entities describe, with no change to propose", async () => {
		const pending = await dataSource().driver.createSchemaBuilder().log();

		expect(pending.upQueries.map(({ query }) => query)).toEqual([]);
	});

	it("leave no migration pending", async () => {
		expect(await dataSource().showMigrations()).toBe(false);
	});

	it("applied every registered migration once and in order", async () => {
		const applied = await dataSource().query<{ name: string }[]>(
			`SELECT name FROM ${MIGRATIONS_TABLE} ORDER BY id`
		);

		expect(applied.map(({ name }) => name)).toEqual(
			migrations.map(Migration => Migration.name)
		);
	});

	it("leave a table for each entity and no table without one", async () => {
		const tables = await dataSource().query<{ tablename: string }[]>(
			`SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> $1 ORDER BY tablename`,
			[MIGRATIONS_TABLE]
		);

		expect(tables.map(({ tablename }) => tablename)).toEqual(
			dataSource()
				.entityMetadatas.map(({ tableName }) => tableName)
				.sort()
		);
	});

	describe("users", () => {
		it("has password_changed_at as a nullable timestamptz", async () => {
			const columns = await dataSource().query<
				{ type: string; nullable: string }[]
			>(
				`SELECT data_type AS type, is_nullable AS nullable
				FROM information_schema.columns
				WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'password_changed_at'`
			);

			expect(columns).toEqual([
				{ type: "timestamp with time zone", nullable: "YES" }
			]);
		});
	});

	describe("refresh_tokens", () => {
		it("has its columns with their types and nullability", async () => {
			const columns = await dataSource().query<
				{ name: string; type: string; nullable: string }[]
			>(
				`SELECT column_name AS name, data_type AS type, is_nullable AS nullable
				FROM information_schema.columns
				WHERE table_schema = current_schema() AND table_name = 'refresh_tokens'
				ORDER BY column_name`
			);

			expect(columns).toEqual([
				{
					name: "created_at",
					type: "timestamp with time zone",
					nullable: "NO"
				},
				{
					name: "expires_at",
					type: "timestamp with time zone",
					nullable: "NO"
				},
				{ name: "id", type: "uuid", nullable: "NO" },
				{
					name: "rotated_at",
					type: "timestamp with time zone",
					nullable: "YES"
				},
				{ name: "token_hash", type: "text", nullable: "NO" },
				{
					name: "updated_at",
					type: "timestamp with time zone",
					nullable: "NO"
				},
				{ name: "user_id", type: "uuid", nullable: "NO" }
			]);
		});

		it("has its primary key, its unique hash and its foreign key to users that cascades on delete", async () => {
			const constraints = await dataSource().query<
				{ name: string; definition: string }[]
			>(
				`SELECT conname AS name, pg_get_constraintdef(oid) AS definition
				FROM pg_constraint
				WHERE conrelid = 'refresh_tokens'::regclass AND contype <> 'n'
				ORDER BY conname`
			);

			expect(constraints).toEqual([
				{
					name: "fk_refresh_tokens_user_id",
					definition:
						"FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
				},
				{ name: "pk_refresh_tokens", definition: "PRIMARY KEY (id)" },
				{
					name: "uq_refresh_tokens_token_hash",
					definition: "UNIQUE (token_hash)"
				}
			]);
		});

		it("has an index on user_id", async () => {
			const indexes = await dataSource().query<{ name: string }[]>(
				`SELECT indexname AS name
				FROM pg_indexes
				WHERE schemaname = current_schema() AND tablename = 'refresh_tokens'
				ORDER BY indexname`
			);

			expect(indexes.map(({ name }) => name)).toEqual([
				"idx_refresh_tokens_user_id",
				"pk_refresh_tokens",
				"uq_refresh_tokens_token_hash"
			]);
		});
	});

	describe("transaction_series", () => {
		it("has its columns with their types and nullability", async () => {
			expect(await columnsOf("transaction_series")).toEqual([
				{
					name: "created_at",
					type: "timestamp with time zone",
					nullable: "NO"
				},
				{ name: "debtor_amount", type: "bigint", nullable: "YES" },
				{ name: "debtor_contact_id", type: "uuid", nullable: "YES" },
				{ name: "debtor_series_id", type: "uuid", nullable: "YES" },
				{
					name: "ended_at",
					type: "timestamp with time zone",
					nullable: "YES"
				},
				{ name: "id", type: "uuid", nullable: "NO" },
				{ name: "installment_total", type: "integer", nullable: "YES" },
				{ name: "kind", type: "USER-DEFINED", nullable: "NO" },
				{
					name: "updated_at",
					type: "timestamp with time zone",
					nullable: "NO"
				},
				{ name: "user_id", type: "uuid", nullable: "NO" }
			]);
		});

		it("has the series_kind enum with recurring and installment", async () => {
			const labels = await dataSource().query<{ label: string }[]>(
				`SELECT e.enumlabel AS label
				FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
				WHERE t.typname = 'series_kind'
				ORDER BY e.enumsortorder`
			);

			expect(labels.map(({ label }) => label)).toEqual([
				"recurring",
				"installment"
			]);
		});

		it("has its primary key and its foreign keys", async () => {
			expect(await constraintsOf("transaction_series")).toEqual([
				{
					name: "fk_transaction_series_debtor_contact_id",
					definition:
						"FOREIGN KEY (debtor_contact_id) REFERENCES contacts(id) DEFERRABLE INITIALLY DEFERRED"
				},
				{
					name: "fk_transaction_series_debtor_series_id",
					definition:
						"FOREIGN KEY (debtor_series_id) REFERENCES transaction_series(id) ON DELETE SET NULL"
				},
				{
					name: "fk_transaction_series_user_id",
					definition:
						"FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
				},
				{
					name: "pk_transaction_series",
					definition: "PRIMARY KEY (id)"
				}
			]);
		});

		it("has an index on each foreign key", async () => {
			expect(await indexesOf("transaction_series")).toEqual([
				"idx_transaction_series_debtor_contact_id",
				"idx_transaction_series_debtor_series_id",
				"idx_transaction_series_user_id",
				"pk_transaction_series"
			]);
		});
	});

	describe("foreign keys to contacts", () => {
		it("wait for the end of the transaction and never cascade", async () => {
			const constraints = await dataSource().query<
				{ name: string; definition: string }[]
			>(
				`SELECT conname AS name, pg_get_constraintdef(oid) AS definition
				FROM pg_constraint
				WHERE confrelid = 'contacts'::regclass
				ORDER BY conname`
			);

			expect(constraints.map(({ name }) => name)).toEqual([
				"fk_contact_adjustments_contact_id",
				"fk_expense_splits_contact_id",
				"fk_sections_default_contact_id",
				"fk_transaction_series_debtor_contact_id",
				"fk_transactions_contact_id"
			]);
			for (const { definition } of constraints)
				expect(definition).toMatch(
					/REFERENCES contacts\(id\) DEFERRABLE INITIALLY DEFERRED$/
				);
		});
	});

	describe("contacts", () => {
		it("has a partial unique index on the owner and the email", async () => {
			const [{ definition }] = await dataSource().query<
				{ definition: string }[]
			>(
				`SELECT indexdef AS definition FROM pg_indexes WHERE indexname = 'idx_contacts_owner_user_id_email'`
			);

			expect(definition).toContain("CREATE UNIQUE INDEX");
			expect(definition).toContain("WHERE (email IS NOT NULL)");
		});
	});

	describe("transactions", () => {
		it("has series_id and installment_number as nullable columns", async () => {
			const columns = await columnsOf("transactions");

			expect(
				columns.filter(({ name }) =>
					["installment_number", "series_id"].includes(name)
				)
			).toEqual([
				{
					name: "installment_number",
					type: "integer",
					nullable: "YES"
				},
				{ name: "series_id", type: "uuid", nullable: "YES" }
			]);
		});

		it("has a foreign key to its series that leaves the row without series when the series is deleted", async () => {
			expect(await constraintsOf("transactions")).toContainEqual({
				name: "fk_transactions_series_id",
				definition:
					"FOREIGN KEY (series_id) REFERENCES transaction_series(id) ON DELETE SET NULL"
			});
		});

		it("has an index on series_id", async () => {
			expect(await indexesOf("transactions")).toContain(
				"idx_transactions_series_id"
			);
		});
	});
});

function dataSource(): DataSource {
	return testApp().get(DataSource);
}

async function columnsOf(table: string) {
	return await dataSource().query<
		{ name: string; type: string; nullable: string }[]
	>(
		`SELECT column_name AS name, data_type AS type, is_nullable AS nullable
		FROM information_schema.columns
		WHERE table_schema = current_schema() AND table_name = $1
		ORDER BY column_name`,
		[table]
	);
}

async function constraintsOf(table: string) {
	return await dataSource().query<{ name: string; definition: string }[]>(
		`SELECT conname AS name, pg_get_constraintdef(oid) AS definition
		FROM pg_constraint
		WHERE conrelid = $1::regclass AND contype <> 'n'
		ORDER BY conname`,
		[table]
	);
}

async function indexesOf(table: string): Promise<string[]> {
	const indexes = await dataSource().query<{ name: string }[]>(
		`SELECT indexname AS name
		FROM pg_indexes
		WHERE schemaname = current_schema() AND tablename = $1
		ORDER BY indexname`,
		[table]
	);

	return indexes.map(({ name }) => name);
}
