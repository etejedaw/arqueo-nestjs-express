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
});

function dataSource(): DataSource {
	return testApp().get(DataSource);
}
