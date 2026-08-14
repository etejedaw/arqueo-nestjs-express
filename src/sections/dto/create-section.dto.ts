import {
	IsBoolean,
	IsIn,
	IsInt,
	IsNotEmpty,
	IsOptional,
	IsString,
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
	@IsString()
	@IsNotEmpty()
	@MaxLength(80)
	@Matches(/[\p{L}\p{N}]/u)
	readonly name: string;

	@IsOptional()
	@Trim()
	@IsString()
	@MaxLength(500)
	readonly description?: string;
	@IsIn(SECTION_TYPES) readonly type: SectionType;
	@ValidateIf(isDefined)
	@IsInt()
	@Min(0)
	@Max(MAX_SORT_ORDER)
	readonly sortOrder?: number;

	@ValidateIf(isDefined) @IsBoolean() readonly countsInTotal?: boolean;
	@ValidateIf(isDefined) @IsIn(SHARE_TYPES) readonly shareType?: ShareType;

	@ValidateIf(isDefined)
	@IsInt()
	@Min(0)
	@Max(MAX_SHARE_VALUE)
	readonly shareValue?: number;

	@IsOptional()
	@IsString()
	@MaxLength(80)
	@Matches(SECTION_CODE_PATTERN)
	readonly code?: string;

	@IsOptional() @IsBoolean() readonly connect?: boolean;
}
