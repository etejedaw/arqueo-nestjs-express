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

import { SHARE_TYPES, ShareType } from "../types/share-type.type";
import { Transaction } from "./transaction.entity";

@Entity("transaction_items")
export class TransactionItem {
	@PrimaryGeneratedColumn("uuid") id: string;

	@Index()
	@Column("uuid")
	transactionId: string;

	@ManyToOne(() => Transaction, (transaction) => transaction.items, {
		onDelete: "CASCADE",
		nullable: false
	})
	@JoinColumn()
	transaction: Relation<Transaction>;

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
	@Column({ type: "date" }) date: string;
	@CreateDateColumn({ type: "timestamptz" }) createdAt: Date;
	@UpdateDateColumn({ type: "timestamptz" }) updatedAt: Date;
}
