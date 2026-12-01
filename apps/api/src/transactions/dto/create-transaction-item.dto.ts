import { PickType } from "@nestjs/mapped-types";
import { IsNotEmpty, IsString } from "class-validator";

import { IsCalendarDate } from "../decorators/is-calendar-date.decorator";
import { CreateTransactionDto } from "./create-transaction.dto";

export class CreateTransactionItemDto extends PickType(CreateTransactionDto, [
	"description",
	"amount",
	"shareType",
	"shareValue"
] as const) {
	@IsCalendarDate() @IsString() @IsNotEmpty() readonly date: string;
}
