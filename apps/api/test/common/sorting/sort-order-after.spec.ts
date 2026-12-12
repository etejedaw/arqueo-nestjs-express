import { sortOrderAfter } from "../../../src/common/sorting/sort-order-after";

const LIMIT = 2_147_483_647;

describe("sortOrderAfter", () => {
	it.each([
		[null, 0],
		[0, 1],
		[7, 8],
		[LIMIT - 1, LIMIT],
		[LIMIT, LIMIT]
	])("after %p answers %p", (last, expected) => {
		expect(sortOrderAfter(last, LIMIT)).toBe(expected);
	});
});
