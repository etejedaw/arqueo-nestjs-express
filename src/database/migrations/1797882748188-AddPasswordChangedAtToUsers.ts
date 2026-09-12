import { MigrationInterface, QueryRunner } from "typeorm";

export class AddPasswordChangedAtToUsers1797882748188 implements MigrationInterface {
	name = "AddPasswordChangedAtToUsers1797882748188";

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE users ADD password_changed_at timestamptz
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE users DROP COLUMN password_changed_at
		`);
	}
}
