import {
	type MonthRef,
	type Section,
	type SectionType,
	type ShareType
} from "../../../../core/models";

export interface SectionEditorData {
	month: MonthRef;
	section: Section | null;
	type: SectionType;
	sections: Section[];
}

export interface SectionEditorResult {
	changed: boolean;
}

export type SectionLink = "connect" | "separate";

export interface SectionFormModel {
	name: string;
	type: SectionType;
	shareType: ShareType;
	shareValue: string;
	countsInTotal: boolean;
	recurringByDefault: boolean;
	description: string;
	sortOrder: string;
	defaultContactId: string;
}
