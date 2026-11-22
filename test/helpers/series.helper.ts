import { DataSource } from "typeorm";

import { testApp } from "./app.helper";

export interface StoredSeriesRow {
	id: string;
	year: number;
	month: number;
	sectionId: string;
	code: string;
	description: string;
	amount: number;
	shareType: string | null;
	shareValue: number | null;
	sortOrder: number;
	notes: string | null;
	paid: boolean;
	paidAt: Date | null;
	installmentNumber: number | null;
	items: number;
}

export interface MonthPosition {
	year: number;
	month: number;
}

export async function storedSeriesRows(
	seriesId: string
): Promise<StoredSeriesRow[]> {
	return await testApp()
		.get(DataSource)
		.query<StoredSeriesRow[]>(
			`SELECT t.id, p.year, p.month, t.section_id AS "sectionId", s.code,
				t.description, t.amount, t.share_type AS "shareType", t.share_value AS "shareValue",
				t.sort_order AS "sortOrder", t.notes, t.paid, t.paid_at AS "paidAt",
				t.installment_number AS "installmentNumber",
				(SELECT COUNT(*)::int FROM transaction_items i WHERE i.transaction_id = t.id) AS items
			FROM transactions t
			JOIN sections s ON s.id = t.section_id
			JOIN periods p ON p.id = s.period_id
			WHERE t.series_id = $1
			ORDER BY p.year, p.month, t.id`,
			[seriesId]
		);
}

export async function seriesMonths(seriesId: string): Promise<string[]> {
	return (await storedSeriesRows(seriesId)).map(monthLabel);
}

export function monthLabel({ year, month }: MonthPosition): string {
	return `${year}-${String(month).padStart(2, "0")}`;
}

export async function seriesIdsOfUser(userId: string): Promise<string[]> {
	const rows = await testApp()
		.get(DataSource)
		.query<{ id: string }[]>(
			`SELECT id FROM transaction_series WHERE user_id = $1 ORDER BY created_at, id`,
			[userId]
		);

	return rows.map(({ id }) => id);
}

export async function expectSeriesInvariants(): Promise<void> {
	const dataSource = testApp().get(DataSource);
	const idsOf = async (sql: string): Promise<string[]> =>
		(await dataSource.query<{ id: string }[]>(sql)).map(({ id }) => id);

	expect({
		twoRowsOfASeriesInAMonth: await idsOf(`
			SELECT t.series_id AS id FROM transactions t
			JOIN sections s ON s.id = t.section_id
			WHERE t.series_id IS NOT NULL
			GROUP BY t.series_id, s.period_id
			HAVING COUNT(*) > 1
		`),
		installmentsWithoutNumberOrPastTheTotal: await idsOf(`
			SELECT t.id FROM transactions t
			JOIN transaction_series ts ON ts.id = t.series_id
			WHERE ts.kind = 'installment'
				AND (t.installment_number IS NULL OR t.installment_number < 1 OR t.installment_number > ts.installment_total)
		`),
		recurringRowsWithNumber: await idsOf(`
			SELECT t.id FROM transactions t
			JOIN transaction_series ts ON ts.id = t.series_id
			WHERE ts.kind = 'recurring' AND t.installment_number IS NOT NULL
		`),
		rowsInSeriesOfAnotherUser: await idsOf(`
			SELECT t.id FROM transactions t
			JOIN transaction_series ts ON ts.id = t.series_id
			JOIN sections s ON s.id = t.section_id
			JOIN periods p ON p.id = s.period_id
			WHERE ts.user_id <> p.user_id
		`),
		rowsWithNumberOutsideASeries: await idsOf(`
			SELECT id FROM transactions
			WHERE series_id IS NULL AND installment_number IS NOT NULL
		`),
		completedInstallmentsStillOpen: await idsOf(`
			SELECT ts.id FROM transaction_series ts
			JOIN transactions t ON t.series_id = ts.id
			WHERE ts.kind = 'installment' AND ts.ended_at IS NULL
				AND t.installment_number = ts.installment_total
		`)
	}).toEqual({
		twoRowsOfASeriesInAMonth: [],
		installmentsWithoutNumberOrPastTheTotal: [],
		recurringRowsWithNumber: [],
		rowsInSeriesOfAnotherUser: [],
		rowsWithNumberOutsideASeries: [],
		completedInstallmentsStillOpen: []
	});
}
