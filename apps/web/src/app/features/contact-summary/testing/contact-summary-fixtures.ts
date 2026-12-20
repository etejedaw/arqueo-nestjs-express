import {
	type ContactSummary,
	type ContactSummaryLine
} from "../../../core/models";

export const PRICI_ID = "7f1c2f0e-3b5a-4c1d-9e2f-0a1b2c3d4e5f";

export function lineFixture(
	extra: Partial<ContactSummaryLine> = {}
): ContactSummaryLine {
	return {
		transactionId: "t-rent",
		sectionId: "s-home",
		sectionName: "Hogar",
		description: "Arriendo",
		amount: 475000,
		installment: null,
		items: [],
		...extra
	};
}

export function summaryFixture(
	extra: Partial<ContactSummary> = {}
): ContactSummary {
	return {
		contact: { id: PRICI_ID, name: "Prici", deletedAt: null },
		shared: { lines: [lineFixture()], subtotal: 475000 },
		owed: {
			lines: [
				lineFixture({
					transactionId: "t-ripley",
					sectionName: "Otros",
					description: "Ripley Prici",
					amount: 210000,
					installment: { number: 3, total: 8 }
				}),
				lineFixture({
					transactionId: "t-debt",
					sectionName: "Otros",
					description: "Deuda Prici",
					amount: 35000,
					items: [
						{
							id: "i-pharmacy",
							description: "Farmacia",
							date: "2026-12-03",
							amount: 35000
						}
					]
				})
			],
			subtotal: 245000
		},
		adjustments: {
			lines: [
				{
					id: "a-credit",
					description: "Remanente Crédito",
					amount: 90000,
					sortOrder: 0
				}
			],
			subtotal: 90000
		},
		total: 810000,
		...extra
	};
}
