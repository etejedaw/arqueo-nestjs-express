import {
	type MonthSummary,
	type Section,
	type SummarySection,
	type Transaction
} from "../../../core/models";

export function sectionFixture(extra: Partial<Section> = {}): Section {
	return {
		id: "s-home",
		code: "hogar",
		name: "Hogar",
		description: null,
		type: "expense",
		sortOrder: 0,
		countsInTotal: true,
		recurringByDefault: false,
		shareType: "percent",
		shareValue: 100,
		...extra
	};
}

export function rowFixture(extra: Partial<Transaction> = {}): Transaction {
	return {
		id: "t-rent",
		sectionId: "s-home",
		description: "Arriendo",
		amount: 650000,
		shareType: null,
		shareValue: null,
		myShare: 650000,
		paid: false,
		paidAt: null,
		sortOrder: 0,
		notes: null,
		series: null,
		installment: null,
		items: [],
		...extra
	};
}

export function summarySectionFixture(
	extra: Partial<SummarySection> = {}
): SummarySection {
	return {
		id: "s-home",
		code: "hogar",
		name: "Hogar",
		type: "expense",
		countsInTotal: true,
		total: 0,
		myShare: 0,
		rowCount: 0,
		paidCount: 0,
		percentOfIncome: 0,
		...extra
	};
}

export function summaryFixture(
	extra: Partial<MonthSummary> = {}
): MonthSummary {
	return {
		sections: [],
		income: 0,
		expenses: 0,
		balance: 0,
		pendingExpenses: 0,
		balancePercentOfIncome: null,
		...extra
	};
}
