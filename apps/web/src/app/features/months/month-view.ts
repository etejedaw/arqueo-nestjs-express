import { type SectionType } from "../../core/models";
import {
	type MonthColumn,
	type MonthData,
	type MonthView,
	type SectionCard
} from "./month-view.model";

function cardsOf(data: MonthData, type: SectionType): SectionCard[] {
	return data.summary.sections.flatMap(summary => {
		const section = data.sections.find(
			candidate => candidate.id === summary.id
		);
		if (summary.type !== type || !section) {
			return [];
		}
		const rows = data.rows.filter(row => row.sectionId === summary.id);
		return [{ summary, section, rows }];
	});
}

function columnOf(data: MonthData, type: SectionType): MonthColumn {
	return { type, cards: cardsOf(data, type) };
}

export function buildMonthView(data: MonthData): MonthView {
	return {
		...data,
		income: columnOf(data, "income"),
		expense: columnOf(data, "expense")
	};
}
