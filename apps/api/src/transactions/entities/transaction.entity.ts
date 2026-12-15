import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	OneToMany,
	OneToOne,
	PrimaryGeneratedColumn,
	type Relation,
	UpdateDateColumn
} from "typeorm";

import { TransactionSeries } from "../series/entities/transaction-series.entity";
import { ExpenseSplit } from "../splits/entities/expense-split.entity";
import { SHARE_TYPES, ShareType } from "../types/share-type.type";
import { TransactionItem } from "./transaction-item.entity";

@Entity("transactions")
export class Transaction {
	@PrimaryGeneratedColumn("uuid") id: string;

	@Index()
	@Column("uuid")
	sectionId: string;

	@ManyToOne("Section", { onDelete: "CASCADE", nullable: false })
	@JoinColumn()
	section: unknown;

	@Column() description: string;
	@Column({ type: "bigint" }) amount: number;

	@Column({
		type: "enum",
		enum: SHARE_TYPES,
		enumName: "share_type",
		nullable: true
	})
	shareType: ShareType | null;

	@Column({ type: "bigint", nullable: true }) shareValue: number | null;
	@Column({ type: "boolean", default: false }) paid: boolean;
	@Column({ type: "timestamptz", nullable: true }) paidAt: Date | null;
	@Column({ type: "integer", default: 0 }) sortOrder: number;
	@Column({ type: "text", nullable: true }) notes: string | null;

	@Index()
	@Column({ type: "uuid", nullable: true })
	seriesId: string | null;

	@ManyToOne(() => TransactionSeries, { onDelete: "SET NULL" })
	@JoinColumn()
	series: Relation<TransactionSeries> | null;

	@Column({ type: "integer", nullable: true }) installmentNumber:
		number | null;

	@Index()
	@Column({ type: "uuid", nullable: true })
	contactId: string | null;

	@ManyToOne("Contact", { deferrable: "INITIALLY DEFERRED" })
	@JoinColumn()
	contact: unknown;

	@OneToOne(() => ExpenseSplit, split => split.transaction, {
		cascade: ["insert"]
	})
	split: Relation<ExpenseSplit> | null;

	@OneToMany(() => TransactionItem, item => item.transaction)
	items: Relation<TransactionItem[]>;

	@CreateDateColumn({ type: "timestamptz" }) createdAt: Date;
	@UpdateDateColumn({ type: "timestamptz" }) updatedAt: Date;
}
