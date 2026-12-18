import {
	type MonthSummary,
	type Section,
	type SectionType,
	type SummarySection,
	type Transaction
} from "../../core/models";

export type ContactNames = ReadonlyMap<string, string>;

export interface SectionCard {
	summary: SummarySection;
	section: Section;
	rows: Transaction[];
	contactNames: ContactNames;
}

export interface MonthColumn {
	type: SectionType;
	cards: SectionCard[];
}

export interface MonthView {
	summary: MonthSummary;
	sections: Section[];
	rows: Transaction[];
	income: MonthColumn;
	expense: MonthColumn;
}

export interface MonthData {
	summary: MonthSummary;
	sections: Section[];
	rows: Transaction[];
}
