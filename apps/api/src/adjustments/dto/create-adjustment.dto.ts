import {
	IsInt,
	IsNotEmpty,
	IsString,
	IsUUID,
	Matches,
	Max,
	MaxLength,
	Min,
	NotEquals,
	ValidateIf
} from "class-validator";

import { Trim } from "../../common/decorators/trim.decorator";
import { MAX_AMOUNT, MAX_SORT_ORDER } from "../adjustments.constants";

const isDefined = (_object: unknown, value: unknown): boolean =>
	value !== undefined;

export class CreateAdjustmentDto {
	@IsUUID() @IsNotEmpty() readonly contactId: string;

	@Trim()
	@Matches(/[\p{L}\p{N}]/u)
	@MaxLength(200)
	@IsString()
	@IsNotEmpty()
	readonly description: string;

	@NotEquals(0)
	@Max(MAX_AMOUNT)
	@Min(-MAX_AMOUNT)
	@IsInt()
	@IsNotEmpty()
	readonly amount: number;

	@Max(MAX_SORT_ORDER)
	@Min(0)
	@IsInt()
	@ValidateIf(isDefined)
	readonly sortOrder?: number;
}
