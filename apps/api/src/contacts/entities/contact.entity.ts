import {
	Column,
	CreateDateColumn,
	DeleteDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
	UpdateDateColumn
} from "typeorm";

@Entity("contacts")
@Index(["ownerUserId", "email"], { unique: true, where: "email IS NOT NULL" })
export class Contact {
	@PrimaryGeneratedColumn("uuid") id: string;

	@Index()
	@Column("uuid")
	ownerUserId: string;

	@ManyToOne("User", { onDelete: "CASCADE", nullable: false })
	@JoinColumn()
	ownerUser: unknown;

	@Column() name: string;
	@Column({ type: "varchar", nullable: true }) email: string | null;
	@CreateDateColumn({ type: "timestamptz" }) createdAt: Date;
	@UpdateDateColumn({ type: "timestamptz" }) updatedAt: Date;
	@DeleteDateColumn({ type: "timestamptz" }) deletedAt: Date | null;
}
