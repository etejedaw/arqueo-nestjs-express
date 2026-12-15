import { MigrationInterface, QueryRunner } from "typeorm";

export class AddContacts1798275353673 implements MigrationInterface {
	name = "AddContacts1798275353673";

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TABLE contacts (
				id uuid NOT NULL DEFAULT gen_random_uuid(),
				owner_user_id uuid NOT NULL,
				name varchar NOT NULL,
				email varchar,
				created_at timestamptz NOT NULL DEFAULT now(),
				updated_at timestamptz NOT NULL DEFAULT now(),
				deleted_at timestamptz,
				CONSTRAINT pk_contacts PRIMARY KEY (id),
				CONSTRAINT fk_contacts_owner_user_id FOREIGN KEY (owner_user_id) REFERENCES users (id) ON DELETE CASCADE
			)
		`);
		await queryRunner.query(`
			CREATE INDEX idx_contacts_owner_user_id ON contacts (owner_user_id)
		`);
		await queryRunner.query(`
			CREATE UNIQUE INDEX idx_contacts_owner_user_id_email ON contacts (owner_user_id, email) WHERE email IS NOT NULL
		`);
		await queryRunner.query(`
			ALTER TABLE sections
				ADD COLUMN default_contact_id uuid,
				ADD CONSTRAINT fk_sections_default_contact_id FOREIGN KEY (default_contact_id) REFERENCES contacts (id) DEFERRABLE INITIALLY DEFERRED
		`);
		await queryRunner.query(`
			CREATE INDEX idx_sections_default_contact_id ON sections (default_contact_id)
		`);
		await queryRunner.query(`
			ALTER TABLE transactions
				ADD COLUMN contact_id uuid,
				ADD CONSTRAINT fk_transactions_contact_id FOREIGN KEY (contact_id) REFERENCES contacts (id) DEFERRABLE INITIALLY DEFERRED
		`);
		await queryRunner.query(`
			CREATE INDEX idx_transactions_contact_id ON transactions (contact_id)
		`);
		await queryRunner.query(`
			ALTER TABLE transaction_series
				ADD COLUMN debtor_contact_id uuid,
				ADD COLUMN debtor_amount bigint,
				ADD COLUMN debtor_series_id uuid,
				ADD CONSTRAINT fk_transaction_series_debtor_contact_id FOREIGN KEY (debtor_contact_id) REFERENCES contacts (id) DEFERRABLE INITIALLY DEFERRED,
				ADD CONSTRAINT fk_transaction_series_debtor_series_id FOREIGN KEY (debtor_series_id) REFERENCES transaction_series (id) ON DELETE SET NULL
		`);
		await queryRunner.query(`
			CREATE INDEX idx_transaction_series_debtor_contact_id ON transaction_series (debtor_contact_id)
		`);
		await queryRunner.query(`
			CREATE INDEX idx_transaction_series_debtor_series_id ON transaction_series (debtor_series_id)
		`);
		await queryRunner.query(`
			CREATE TABLE expense_splits (
				id uuid NOT NULL DEFAULT gen_random_uuid(),
				transaction_id uuid NOT NULL,
				contact_id uuid NOT NULL,
				created_at timestamptz NOT NULL DEFAULT now(),
				updated_at timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT pk_expense_splits PRIMARY KEY (id),
				CONSTRAINT uq_expense_splits_transaction_id UNIQUE (transaction_id),
				CONSTRAINT fk_expense_splits_transaction_id FOREIGN KEY (transaction_id) REFERENCES transactions (id) ON DELETE CASCADE,
				CONSTRAINT fk_expense_splits_contact_id FOREIGN KEY (contact_id) REFERENCES contacts (id) DEFERRABLE INITIALLY DEFERRED
			)
		`);
		await queryRunner.query(`
			CREATE INDEX idx_expense_splits_contact_id ON expense_splits (contact_id)
		`);
		await queryRunner.query(`
			CREATE TABLE contact_adjustments (
				id uuid NOT NULL DEFAULT gen_random_uuid(),
				period_id uuid NOT NULL,
				contact_id uuid NOT NULL,
				description varchar NOT NULL,
				amount bigint NOT NULL,
				sort_order integer NOT NULL DEFAULT 0,
				created_at timestamptz NOT NULL DEFAULT now(),
				updated_at timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT pk_contact_adjustments PRIMARY KEY (id),
				CONSTRAINT fk_contact_adjustments_period_id FOREIGN KEY (period_id) REFERENCES periods (id) ON DELETE CASCADE,
				CONSTRAINT fk_contact_adjustments_contact_id FOREIGN KEY (contact_id) REFERENCES contacts (id) DEFERRABLE INITIALLY DEFERRED
			)
		`);
		await queryRunner.query(`
			CREATE INDEX idx_contact_adjustments_period_id ON contact_adjustments (period_id)
		`);
		await queryRunner.query(`
			CREATE INDEX idx_contact_adjustments_contact_id ON contact_adjustments (contact_id)
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			DROP TABLE contact_adjustments
		`);
		await queryRunner.query(`
			DROP TABLE expense_splits
		`);
		await queryRunner.query(`
			ALTER TABLE transaction_series
				DROP COLUMN debtor_series_id,
				DROP COLUMN debtor_amount,
				DROP COLUMN debtor_contact_id
		`);
		await queryRunner.query(`
			ALTER TABLE transactions DROP COLUMN contact_id
		`);
		await queryRunner.query(`
			ALTER TABLE sections DROP COLUMN default_contact_id
		`);
		await queryRunner.query(`
			DROP TABLE contacts
		`);
	}
}
