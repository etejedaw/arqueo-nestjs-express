import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
	UpdateDateColumn
} from "typeorm";

@Entity("contact_adjustments")
export class Adjustment {
	@PrimaryGeneratedColumn("uuid") id: string;

	@Index()
	@Column("uuid")
	periodId: string;

	@ManyToOne("Period", { onDelete: "CASCADE", nullable: false })
	@JoinColumn()
	period: unknown;

	@Index()
	@Column("uuid")
	contactId: string;

	@ManyToOne("Contact", {
		deferrable: "INITIALLY DEFERRED",
		nullable: false
	})
	@JoinColumn()
	contact: unknown;

	@Column() description: string;
	@Column({ type: "bigint" }) amount: number;
	@Column({ type: "integer", default: 0 }) sortOrder: number;
	@CreateDateColumn({ type: "timestamptz" }) createdAt: Date;
	@UpdateDateColumn({ type: "timestamptz" }) updatedAt: Date;
}
