import { IsIn, IsOptional } from "class-validator";

import type { SeriesScope } from "../types/series-scope.type";
import { SERIES_SCOPES } from "../types/series-scope.type";

export class SeriesScopeDto {
	@IsIn(SERIES_SCOPES) @IsOptional() readonly scope?: SeriesScope;
}
