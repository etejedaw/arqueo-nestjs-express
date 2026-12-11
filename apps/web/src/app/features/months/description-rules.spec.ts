import { lacksLetterOrDigit } from "./description-rules";

describe("description rules", () => {
	it.each(["Arriendo", "CMR", "2x1", "Café ñandú"])("accepts %s", text => {
		expect(lacksLetterOrDigit(text)).toBe(false);
	});

	it("rejects text made only of symbols and leaves empty text to required", () => {
		expect(lacksLetterOrDigit("---")).toBe(true);
		expect(lacksLetterOrDigit("   ")).toBe(false);
	});
});
