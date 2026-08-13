import {
	Column,
	CreateDateColumn,
	Entity,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
	Unique,
	UpdateDateColumn
} from "typeorm";

@Entity("periods")
@Unique(["userId", "year", "month"])
export class Period {
	@PrimaryGeneratedColumn("uuid") id: string;
	@Column("uuid") userId: string;

	@ManyToOne("User", { onDelete: "CASCADE", nullable: false })
	@JoinColumn()
	user: unknown;

	@Column({ type: "smallint" }) year: number;
	@Column({ type: "smallint" }) month: number;
	@CreateDateColumn({ type: "timestamptz" }) createdAt: Date;
	@UpdateDateColumn({ type: "timestamptz" }) updatedAt: Date;
}
