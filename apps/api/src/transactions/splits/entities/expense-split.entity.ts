import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	OneToOne,
	PrimaryGeneratedColumn,
	type Relation,
	UpdateDateColumn
} from "typeorm";

import { Transaction } from "../../entities/transaction.entity";

@Entity("expense_splits")
export class ExpenseSplit {
	@PrimaryGeneratedColumn("uuid") id: string;
	@Column("uuid") transactionId: string;

	@OneToOne(() => Transaction, transaction => transaction.split, {
		onDelete: "CASCADE",
		nullable: false
	})
	@JoinColumn()
	transaction: Relation<Transaction>;

	@Index()
	@Column("uuid")
	contactId: string;

	@ManyToOne("Contact", {
		deferrable: "INITIALLY DEFERRED",
		nullable: false
	})
	@JoinColumn()
	contact: unknown;

	@CreateDateColumn({ type: "timestamptz" }) createdAt: Date;
	@UpdateDateColumn({ type: "timestamptz" }) updatedAt: Date;
}
