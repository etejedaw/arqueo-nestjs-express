import { Expose } from "class-transformer";

import type { SeriesKind } from "../series/types/series-kind.type";

export class SeriesResponse {
	@Expose() readonly id: string;
	@Expose() readonly kind: SeriesKind;
	@Expose() readonly endedAt: Date | null;
}
