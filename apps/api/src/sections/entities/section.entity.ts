import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
	Unique,
	UpdateDateColumn
} from "typeorm";

import type { SectionType } from "../types/section-type.type";
import { SECTION_TYPES } from "../types/section-type.type";
import type { ShareType } from "../types/share-type.type";
import { SHARE_TYPES } from "../types/share-type.type";

@Entity("sections")
@Unique(["periodId", "code"])
export class Section {
	@PrimaryGeneratedColumn("uuid") id: string;
	@Column("uuid") periodId: string;

	@ManyToOne("Period", { onDelete: "CASCADE", nullable: false })
	@JoinColumn()
	period: unknown;

	@Column() code: string;
	@Column() name: string;
	@Column({ type: "text", nullable: true }) description: string | null;
	@Column({ type: "enum", enum: SECTION_TYPES, enumName: "section_type" })
	type: SectionType;
	@Column({ type: "integer", default: 0 }) sortOrder: number;
	@Column({ type: "boolean", default: true }) countsInTotal: boolean;
	@Column({ type: "boolean", default: false }) recurringByDefault: boolean;
	@Column({
		type: "enum",
		enum: SHARE_TYPES,
		enumName: "share_type",
		default: "percent"
	})
	shareType: ShareType;
	@Column({ type: "bigint", default: 100 }) shareValue: number;

	@Index()
	@Column({ type: "uuid", nullable: true })
	defaultContactId: string | null;

	@ManyToOne("Contact", { deferrable: "INITIALLY DEFERRED" })
	@JoinColumn()
	defaultContact: unknown;

	@CreateDateColumn({ type: "timestamptz" }) createdAt: Date;
	@UpdateDateColumn({ type: "timestamptz" }) updatedAt: Date;
}
