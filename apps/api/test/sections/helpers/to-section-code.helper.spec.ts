import {
	FALLBACK_SECTION_CODE,
	pickFreeCode,
	SECTION_CODE_PATTERN,
	toSectionCode
} from "../../../src/sections/helpers/to-section-code.helper";

describe("toSectionCode", () => {
	it.each([
		["Créditos", "creditos"],
		["Creditos", "creditos"],
		["Egresos Hogar", "egresos-hogar"],
		["  Gas & Luz!! ", "gas-luz"],
		["--Ahorro--", "ahorro"],
		["Año   2026", "ano-2026"],
		["🏠 Hogar", "hogar"]
	])("turns %p into %p", (name, expected) => {
		expect(toSectionCode(name)).toBe(expected);
	});

	it.each(["Привет", "日本語", "مرحبا", "!!!", "🏠"])(
		"falls back to the fixed base code when %p leaves no latin letter or digit",
		name => {
			expect(toSectionCode(name)).toBe(FALLBACK_SECTION_CODE);
		}
	);

	it("produces codes that match the section code pattern", () => {
		expect(SECTION_CODE_PATTERN.test(toSectionCode("Ñandú & Café"))).toBe(
			true
		);
	});
});

describe("pickFreeCode", () => {
	it("returns the base when it is free", () => {
		expect(pickFreeCode("hogar", new Set(["otro"]))).toBe("hogar");
	});

	it("appends -2 when the base is taken", () => {
		expect(pickFreeCode("hogar", new Set(["hogar"]))).toBe("hogar-2");
	});

	it("returns the first free suffix", () => {
		const taken = new Set(["hogar", "hogar-2", "hogar-3", "hogar-5"]);

		expect(pickFreeCode("hogar", taken)).toBe("hogar-4");
	});
});

describe("SECTION_CODE_PATTERN", () => {
	it.each(["a", "egresos-hogar", "gas-2"])("accepts %p", code => {
		expect(SECTION_CODE_PATTERN.test(code)).toBe(true);
	});

	it.each(["", "-a", "a-", "a--b", "A", "a b", "ñ"])("rejects %p", code => {
		expect(SECTION_CODE_PATTERN.test(code)).toBe(false);
	});
});
