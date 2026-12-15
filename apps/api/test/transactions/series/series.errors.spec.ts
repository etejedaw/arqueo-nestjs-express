import { DomainError } from "../../../src/common/errors/domain.error";
import { SeriesDebtorChangedError } from "../../../src/transactions/series/series.errors";

describe("series errors", () => {
	it("keeps the debtor change out of the domain errors, so it never reaches the client as one", () => {
		const error = new SeriesDebtorChangedError("s1");

		expect(error).not.toBeInstanceOf(DomainError);
		expect(error).toMatchObject({
			name: "SeriesDebtorChangedError",
			seriesId: "s1"
		});
	});
});
