import { sectionFixture } from "../../testing/month-fixtures";
import { type SectionEditorData } from "./section-editor.model";
import {
	createSectionBody,
	initialSectionModel,
	matchingCode,
	updateSectionBody
} from "./section-form";

const home = sectionFixture({ sortOrder: 4 });

function data(extra: Partial<SectionEditorData> = {}): SectionEditorData {
	return {
		month: { year: 2026, month: 12 },
		section: null,
		type: "income",
		sections: [home],
		...extra
	};
}

describe("section form", () => {
	it("starts a new section of the asked type after the last one", () => {
		expect(initialSectionModel(data())).toEqual({
			name: "",
			type: "income",
			shareType: "percent",
			shareValue: "100",
			countsInTotal: true,
			recurringByDefault: false,
			description: "",
			sortOrder: "5",
			defaultContactId: ""
		});
	});

	it("finds a code of earlier months by its name, ignoring case and accents", () => {
		const codes = [
			{ code: "creditos", name: "Créditos" },
			{ code: "hogar", name: "Casa" }
		];

		expect(matchingCode("  créditos ", codes, [])).toEqual(codes[0]);
		expect(matchingCode("hogar", codes, [])).toEqual(codes[1]);
		expect(matchingCode("Banco", codes, [])).toBeNull();
		expect(matchingCode("", codes, [])).toBeNull();
	});

	it("does not offer a code that this month already has", () => {
		expect(
			matchingCode("Hogar", [{ code: "hogar", name: "Hogar" }], [home])
		).toBeNull();
	});

	it("connects with the earlier section by its code or creates it apart", () => {
		const model = {
			...initialSectionModel(data()),
			name: "Casa",
			description: " Gastos fijos "
		};
		const match = { code: "hogar", name: "Casa" };

		expect(createSectionBody(model, match, "connect")).toEqual({
			name: "Casa",
			type: "income",
			shareType: "percent",
			shareValue: 100,
			countsInTotal: true,
			recurringByDefault: false,
			description: "Gastos fijos",
			sortOrder: 5,
			code: "hogar"
		});
		expect(createSectionBody(model, match, "separate")).toMatchObject({
			connect: false
		});
		expect(createSectionBody(model, null, "connect")).not.toHaveProperty(
			"code"
		);
	});

	it("sends the default contact only for expenses and clears it with null", () => {
		const section = sectionFixture({ defaultContactId: "c-prici" });
		const model = {
			...initialSectionModel(data({ type: "expense" })),
			name: "Hogar",
			defaultContactId: "c-prici"
		};

		expect(createSectionBody(model, null, "connect")).toMatchObject({
			defaultContactId: "c-prici"
		});
		expect(
			createSectionBody({ ...model, type: "income" }, null, "connect")
		).not.toHaveProperty("defaultContactId");
		expect(
			updateSectionBody(
				{
					...initialSectionModel(data({ section })),
					defaultContactId: ""
				},
				section
			)
		).toEqual({ defaultContactId: null });
	});

	it("updates only what changed, sends the share whole and clears the description with null", () => {
		const section = sectionFixture({ description: "Casa" });
		const model = {
			...initialSectionModel(data({ section })),
			shareValue: "50",
			countsInTotal: false,
			description: ""
		};

		expect(updateSectionBody(model, section)).toEqual({
			shareType: "percent",
			shareValue: 50,
			countsInTotal: false,
			description: null
		});
		expect(
			updateSectionBody(initialSectionModel(data({ section })), section)
		).toEqual({});
	});
});
