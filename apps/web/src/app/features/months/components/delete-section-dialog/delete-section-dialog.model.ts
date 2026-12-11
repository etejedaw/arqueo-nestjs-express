import { type MonthRef, type Section } from "../../../../core/models";

export interface DeleteSectionData {
	month: MonthRef;
	section: Section;
	rowCount: number;
}

export interface DeleteSectionResult {
	deleted: boolean;
}
