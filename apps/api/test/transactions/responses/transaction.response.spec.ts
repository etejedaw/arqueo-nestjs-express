import "reflect-metadata";

import { instanceToPlain, plainToInstance } from "class-transformer";

import { TransactionResponse } from "../../../src/transactions/responses/transaction.response";

const PAID_AT = new Date("2026-09-05T22:10:00.000Z");
const TIMESTAMP = new Date("2026-09-01T12:00:00.000Z");
const SERIALIZE_OPTIONS = { excludeExtraneousValues: true };

function serialize(value: object): unknown {
	return JSON.parse(
		JSON.stringify(
			instanceToPlain(
				plainToInstance(TransactionResponse, value, SERIALIZE_OPTIONS),
				SERIALIZE_OPTIONS
			)
		)
	);
}

describe("TransactionResponse", () => {
	it("publishes exactly the fields of the row and of its items", () => {
		expect(
			serialize({
				id: "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76",
				sectionId: "c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e7f",
				section: { id: "c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e7f" },
				description: "Arriendo",
				amount: 45990,
				shareType: null,
				shareValue: null,
				myShare: 22995,
				paid: true,
				paidAt: PAID_AT,
				sortOrder: 0,
				notes: null,
				createdAt: TIMESTAMP,
				updatedAt: TIMESTAMP,
				items: [
					{
						id: "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b",
						transactionId: "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76",
						description: "Supermercado",
						amount: 45990,
						shareType: "percent",
						shareValue: 50,
						myShare: 22995,
						date: "2026-09-03",
						createdAt: TIMESTAMP,
						updatedAt: TIMESTAMP
					}
				]
			})
		).toEqual({
			id: "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76",
			sectionId: "c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e7f",
			description: "Arriendo",
			amount: 45990,
			shareType: null,
			shareValue: null,
			myShare: 22995,
			paid: true,
			paidAt: "2026-09-05T22:10:00.000Z",
			sortOrder: 0,
			notes: null,
			items: [
				{
					id: "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b",
					description: "Supermercado",
					amount: 45990,
					shareType: "percent",
					shareValue: 50,
					myShare: 22995,
					date: "2026-09-03"
				}
			]
		});
	});

	it("publishes an unpaid row without items", () => {
		expect(
			serialize({
				id: "5d0c8f3e-7a21-4b6e-9f43-2c1d0e9b8a76",
				paid: false,
				paidAt: null,
				items: []
			})
		).toMatchObject({ paid: false, paidAt: null, items: [] });
	});
});
