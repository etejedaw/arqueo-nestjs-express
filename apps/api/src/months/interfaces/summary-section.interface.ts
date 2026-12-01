import type { SectionType } from "../types/section-type.type";

export interface SummarySection {
	id: string;
	code: string;
	name: string;
	type: SectionType;
	countsInTotal: boolean;
}
