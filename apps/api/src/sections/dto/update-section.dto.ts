import { OmitType, PartialType } from "@nestjs/mapped-types";

import { CreateSectionDto } from "./create-section.dto";

export class UpdateSectionDto extends PartialType(
	OmitType(CreateSectionDto, ["code", "connect", "type"] as const),
	{ skipNullProperties: false }
) {}
