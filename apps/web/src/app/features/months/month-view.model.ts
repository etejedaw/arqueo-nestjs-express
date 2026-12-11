import {
	type MonthSummary,
	type Section,
	type SectionType,
	type SummarySection,
	type Transaction
} from "../../core/models";

export interface SectionCard {
	summary: SummarySection;
	section: Section;
	rows: Transaction[];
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
