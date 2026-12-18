import { type SectionType } from "../../core/models";
import {
	type ContactNames,
	type MonthColumn,
	type MonthData,
	type MonthView,
	type SectionCard
} from "./month-view.model";

function cardsOf(
	data: MonthData,
	contactNames: ContactNames,
	type: SectionType
): SectionCard[] {
	return data.summary.sections.flatMap(summary => {
		const section = data.sections.find(
			candidate => candidate.id === summary.id
		);
		if (summary.type !== type || !section) {
			return [];
		}
		const rows = data.rows.filter(row => row.sectionId === summary.id);
		return [{ summary, section, rows, contactNames }];
	});
}

function columnOf(
	data: MonthData,
	contactNames: ContactNames,
	type: SectionType
): MonthColumn {
	return { type, cards: cardsOf(data, contactNames, type) };
}

export function buildMonthView(
	data: MonthData,
	contactNames: ContactNames = new Map()
): MonthView {
	return {
		...data,
		income: columnOf(data, contactNames, "income"),
		expense: columnOf(data, contactNames, "expense")
	};
}
