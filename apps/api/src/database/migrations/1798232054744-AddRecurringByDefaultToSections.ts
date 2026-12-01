import { MigrationInterface, QueryRunner } from "typeorm";

export class AddRecurringByDefaultToSections1798232054744 implements MigrationInterface {
	name = "AddRecurringByDefaultToSections1798232054744";

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE sections ADD recurring_by_default boolean NOT NULL DEFAULT false
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE sections DROP COLUMN recurring_by_default
		`);
	}
}
