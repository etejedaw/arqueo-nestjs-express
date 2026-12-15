import { isDebtor } from "../../../src/transactions/decorators/is-debtor.decorator";

const ID = "aa11bb22-cc33-4d44-8e55-ff6677889900";
const DEBTOR = { contactId: ID, amount: 210_000, sectionId: ID };

describe("isDebtor", () => {
	it("accepts the three fields", () => {
		expect(isDebtor(DEBTOR)).toBe(true);
	});

	it.each([
		null,
		[],
		"x",
		{},
		{ contactId: ID, amount: 1 },
		{ ...DEBTOR, extra: 1 },
		{ ...DEBTOR, amount: 0 },
		{ ...DEBTOR, amount: -1 },
		{ ...DEBTOR, amount: 1.5 },
		{ ...DEBTOR, amount: "1" },
		{ ...DEBTOR, amount: Number.MAX_SAFE_INTEGER + 1 },
		{ ...DEBTOR, contactId: "abc" },
		{ ...DEBTOR, sectionId: null }
	])("rejects %p", value => {
		expect(isDebtor(value)).toBe(false);
	});
});
