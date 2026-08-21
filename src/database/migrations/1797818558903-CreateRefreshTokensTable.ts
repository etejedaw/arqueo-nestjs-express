import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateRefreshTokensTable1797818558903 implements MigrationInterface {
	name = "CreateRefreshTokensTable1797818558903";

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TABLE refresh_tokens (
				id uuid NOT NULL DEFAULT gen_random_uuid(),
				user_id uuid NOT NULL,
				token_hash text NOT NULL,
				expires_at timestamptz NOT NULL,
				rotated_at timestamptz,
				created_at timestamptz NOT NULL DEFAULT now(),
				updated_at timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT pk_refresh_tokens PRIMARY KEY (id),
				CONSTRAINT uq_refresh_tokens_token_hash UNIQUE (token_hash),
				CONSTRAINT fk_refresh_tokens_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
			)
		`);
		await queryRunner.query(`
			CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens (user_id)
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP TABLE refresh_tokens`);
	}
}
