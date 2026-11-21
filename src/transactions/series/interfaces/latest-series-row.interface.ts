import type { SeriesRowPosition } from "./series-row-position.interface";

export interface LatestSeriesRow extends SeriesRowPosition {
	id: string;
	seriesId: string;
	code: string;
}
