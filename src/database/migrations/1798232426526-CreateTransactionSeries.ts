import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateTransactionSeries1798232426526 implements MigrationInterface {
	name = "CreateTransactionSeries1798232426526";

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TYPE series_kind AS ENUM ('recurring', 'installment')
		`);
		await queryRunner.query(`
			CREATE TABLE transaction_series (
				id uuid NOT NULL DEFAULT gen_random_uuid(),
				user_id uuid NOT NULL,
				kind series_kind NOT NULL,
				installment_total integer,
				ended_at timestamptz,
				created_at timestamptz NOT NULL DEFAULT now(),
				updated_at timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT pk_transaction_series PRIMARY KEY (id),
				CONSTRAINT fk_transaction_series_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
			)
		`);
		await queryRunner.query(`
			CREATE INDEX idx_transaction_series_user_id ON transaction_series (user_id)
		`);
		await queryRunner.query(`
			ALTER TABLE transactions
				ADD COLUMN series_id uuid,
				ADD COLUMN installment_number integer,
				ADD CONSTRAINT fk_transactions_series_id FOREIGN KEY (series_id) REFERENCES transaction_series (id) ON DELETE SET NULL
		`);
		await queryRunner.query(`
			CREATE INDEX idx_transactions_series_id ON transactions (series_id)
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP INDEX idx_transactions_series_id`);
		await queryRunner.query(`
			ALTER TABLE transactions
				DROP CONSTRAINT fk_transactions_series_id,
				DROP COLUMN installment_number,
				DROP COLUMN series_id
		`);
		await queryRunner.query(`DROP TABLE transaction_series`);
		await queryRunner.query(`DROP TYPE series_kind`);
	}
}
