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
import { SECTION_CODE_PATTERN } from "../helpers/to-section-code.helper";
import { MAX_SHARE_VALUE, MAX_SORT_ORDER } from "../sections.constants";
import type { SectionType } from "../types/section-type.type";
import { SECTION_TYPES } from "../types/section-type.type";
import type { ShareType } from "../types/share-type.type";
import { SHARE_TYPES } from "../types/share-type.type";

const isDefined = (_object: unknown, value: unknown): boolean =>
	value !== undefined;

export class CreateSectionDto {
	@Trim()
	@Matches(/[\p{L}\p{N}]/u)
	@MaxLength(80)
	@IsString()
	@IsNotEmpty()
	readonly name: string;

	@Trim()
	@MaxLength(500)
	@IsString()
	@IsOptional()
	readonly description?: string;

	@IsIn(SECTION_TYPES) readonly type: SectionType;

	@Max(MAX_SORT_ORDER)
	@Min(0)
	@IsInt()
	@ValidateIf(isDefined)
	readonly sortOrder?: number;

	@IsBoolean() @ValidateIf(isDefined) readonly countsInTotal?: boolean;

	@IsBoolean()
	@ValidateIf(isDefined)
	readonly recurringByDefault?: boolean;

	@IsIn(SHARE_TYPES) @ValidateIf(isDefined) readonly shareType?: ShareType;

	@Max(MAX_SHARE_VALUE)
	@Min(0)
	@IsInt()
	@ValidateIf(isDefined)
	readonly shareValue?: number;

	@IsUUID() @IsOptional() readonly defaultContactId?: string | null;

	@Matches(SECTION_CODE_PATTERN)
	@MaxLength(80)
	@IsString()
	@IsOptional()
	readonly code?: string;

	@IsBoolean() @IsOptional() readonly connect?: boolean;
}
