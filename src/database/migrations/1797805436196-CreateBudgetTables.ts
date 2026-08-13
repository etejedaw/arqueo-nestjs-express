import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateBudgetTables1797805436196 implements MigrationInterface {
	name = "CreateBudgetTables1797805436196";

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TYPE share_type AS ENUM ('percent', 'fixed')
		`);
		await queryRunner.query(`
			CREATE TYPE section_type AS ENUM ('income', 'expense')
		`);
		await queryRunner.query(`
			CREATE TABLE periods (
				id uuid NOT NULL DEFAULT gen_random_uuid(),
				user_id uuid NOT NULL,
				year smallint NOT NULL,
				month smallint NOT NULL,
				created_at timestamptz NOT NULL DEFAULT now(),
				updated_at timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT pk_periods PRIMARY KEY (id),
				CONSTRAINT uq_periods_user_id_year_month UNIQUE (user_id, year, month),
				CONSTRAINT fk_periods_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
			)
		`);
		await queryRunner.query(`
			CREATE TABLE sections (
				id uuid NOT NULL DEFAULT gen_random_uuid(),
				period_id uuid NOT NULL,
				code character varying NOT NULL,
				name character varying NOT NULL,
				description text,
				type section_type NOT NULL,
				sort_order integer NOT NULL DEFAULT '0',
				counts_in_total boolean NOT NULL DEFAULT true,
				share_type share_type NOT NULL DEFAULT 'percent',
				share_value bigint NOT NULL DEFAULT '100',
				created_at timestamptz NOT NULL DEFAULT now(),
				updated_at timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT pk_sections PRIMARY KEY (id),
				CONSTRAINT uq_sections_period_id_code UNIQUE (period_id, code),
				CONSTRAINT fk_sections_period_id FOREIGN KEY (period_id) REFERENCES periods (id) ON DELETE CASCADE
			)
		`);
		await queryRunner.query(`
			CREATE TABLE transactions (
				id uuid NOT NULL DEFAULT gen_random_uuid(),
				section_id uuid NOT NULL,
				description character varying NOT NULL,
				amount bigint NOT NULL,
				share_type share_type,
				share_value bigint,
				paid boolean NOT NULL DEFAULT false,
				paid_at timestamptz,
				sort_order integer NOT NULL DEFAULT '0',
				notes text,
				created_at timestamptz NOT NULL DEFAULT now(),
				updated_at timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT pk_transactions PRIMARY KEY (id),
				CONSTRAINT fk_transactions_section_id FOREIGN KEY (section_id) REFERENCES sections (id) ON DELETE CASCADE
			)
		`);
		await queryRunner.query(`
			CREATE INDEX idx_transactions_section_id ON transactions (section_id)
		`);
		await queryRunner.query(`
			CREATE TABLE transaction_items (
				id uuid NOT NULL DEFAULT gen_random_uuid(),
				transaction_id uuid NOT NULL,
				description character varying NOT NULL,
				amount bigint NOT NULL,
				share_type share_type,
				share_value bigint,
				date date NOT NULL,
				created_at timestamptz NOT NULL DEFAULT now(),
				updated_at timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT pk_transaction_items PRIMARY KEY (id),
				CONSTRAINT fk_transaction_items_transaction_id FOREIGN KEY (transaction_id) REFERENCES transactions (id) ON DELETE CASCADE
			)
		`);
		await queryRunner.query(`
			CREATE INDEX idx_transaction_items_transaction_id ON transaction_items (transaction_id)
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP TABLE transaction_items`);
		await queryRunner.query(`DROP TABLE transactions`);
		await queryRunner.query(`DROP TABLE sections`);
		await queryRunner.query(`DROP TABLE periods`);
		await queryRunner.query(`DROP TYPE section_type`);
		await queryRunner.query(`DROP TYPE share_type`);
	}
}
