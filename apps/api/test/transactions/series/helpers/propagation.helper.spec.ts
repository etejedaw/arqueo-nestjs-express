import { mergePropagations } from "../../../../src/transactions/series/helpers/propagation.helper";

const OCTOBER = { year: 2026, month: 10 };
const NOVEMBER = { year: 2026, month: 11 };
const JANUARY = { year: 2027, month: 1 };

describe("mergePropagations", () => {
	it("lists each month once, in order, and as skipped if any series skipped it", () => {
		expect(
			mergePropagations(
				{ applied: [JANUARY, OCTOBER], skipped: [] },
				{ applied: [OCTOBER], skipped: [JANUARY, NOVEMBER] }
			)
		).toEqual({ applied: [OCTOBER], skipped: [NOVEMBER, JANUARY] });
	});
});
