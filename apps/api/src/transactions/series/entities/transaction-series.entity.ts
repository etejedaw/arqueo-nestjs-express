import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
	type Relation,
	UpdateDateColumn
} from "typeorm";

import type { SeriesKind } from "../types/series-kind.type";
import { SERIES_KINDS } from "../types/series-kind.type";

@Entity("transaction_series")
export class TransactionSeries {
	@PrimaryGeneratedColumn("uuid") id: string;

	@Index()
	@Column("uuid")
	userId: string;

	@ManyToOne("User", { onDelete: "CASCADE", nullable: false })
	@JoinColumn()
	user: unknown;

	@Column({ type: "enum", enum: SERIES_KINDS, enumName: "series_kind" })
	kind: SeriesKind;

	@Column({ type: "integer", nullable: true }) installmentTotal:
		number | null;
	@Column({ type: "timestamptz", nullable: true }) endedAt: Date | null;

	@Index()
	@Column({ type: "uuid", nullable: true })
	debtorContactId: string | null;

	@ManyToOne("Contact", { deferrable: "INITIALLY DEFERRED" })
	@JoinColumn()
	debtorContact: unknown;

	@Column({ type: "bigint", nullable: true }) debtorAmount: number | null;

	@Index()
	@Column({ type: "uuid", nullable: true })
	debtorSeriesId: string | null;

	@ManyToOne(() => TransactionSeries, { onDelete: "SET NULL" })
	@JoinColumn()
	debtorSeries: Relation<TransactionSeries> | null;

	@CreateDateColumn({ type: "timestamptz" }) createdAt: Date;
	@UpdateDateColumn({ type: "timestamptz" }) updatedAt: Date;
}
