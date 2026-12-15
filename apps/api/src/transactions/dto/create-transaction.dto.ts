import {
	IsBoolean,
	IsIn,
	IsInt,
	IsNotEmpty,
	IsOptional,
	IsString,
	IsUUID,
	Matches,
	Max,
	MaxLength,
	Min,
	ValidateIf
} from "class-validator";

import { Trim } from "../../common/decorators/trim.decorator";
import { ExcludesInstallment } from "../decorators/excludes-installment.decorator";
import { IsDebtor } from "../decorators/is-debtor.decorator";
import { IsInstallment } from "../decorators/is-installment.decorator";
import type { Debtor } from "../interfaces/debtor.interface";
import type { Installment } from "../interfaces/installment.interface";
import {
	MAX_AMOUNT,
	MAX_DESCRIPTION_LENGTH,
	MAX_SHARE_VALUE,
	MAX_SORT_ORDER
} from "../transactions.constants";
import type { ShareType } from "../types/share-type.type";
import { SHARE_TYPES } from "../types/share-type.type";

const isDefined = (_object: unknown, value: unknown): boolean =>
	value !== undefined;

export class CreateTransactionDto {
	@IsUUID() @IsNotEmpty() readonly sectionId: string;

	@Trim()
	@Matches(/[\p{L}\p{N}]/u)
	@MaxLength(MAX_DESCRIPTION_LENGTH)
	@IsString()
	@IsNotEmpty()
	readonly description: string;

	@Max(MAX_AMOUNT)
	@Min(-MAX_AMOUNT)
	@IsInt()
	@IsNotEmpty()
	readonly amount: number;

	@IsIn(SHARE_TYPES) @IsOptional() readonly shareType?: ShareType | null;

	@Max(MAX_SHARE_VALUE)
	@Min(0)
	@IsInt()
	@IsOptional()
	readonly shareValue?: number | null;

	@IsBoolean() @ValidateIf(isDefined) readonly paid?: boolean;

	@Trim()
	@MaxLength(2000)
	@IsString()
	@IsOptional()
	readonly notes?: string | null;

	@Max(MAX_SORT_ORDER)
	@Min(0)
	@IsInt()
	@ValidateIf(isDefined)
	readonly sortOrder?: number;

	@ExcludesInstallment()
	@IsBoolean()
	@ValidateIf(isDefined)
	readonly recurring?: boolean;

	@IsInstallment() @ValidateIf(isDefined) readonly installment?: Installment;

	@IsUUID() @IsOptional() readonly contactId?: string | null;
	@IsUUID() @IsOptional() readonly splitContactId?: string | null;
	@IsDebtor() @IsOptional() readonly debtor?: Debtor | null;
}
