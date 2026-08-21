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

@Entity("refresh_tokens")
export class RefreshToken {
	@PrimaryGeneratedColumn("uuid") id: string;

	@Index()
	@Column("uuid")
	userId: string;

	@ManyToOne("User", { onDelete: "CASCADE", nullable: false })
	@JoinColumn()
	user: unknown;

	@Column({ type: "text", unique: true }) tokenHash: string;
	@Column({ type: "timestamptz" }) expiresAt: Date;
	@Column({ type: "timestamptz", nullable: true }) rotatedAt: Date | null;
	@CreateDateColumn({ type: "timestamptz" }) createdAt: Date;
	@UpdateDateColumn({ type: "timestamptz" }) updatedAt: Date;
}
