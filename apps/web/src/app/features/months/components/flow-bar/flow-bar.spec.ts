import "@testing-library/jest-dom/vitest";

import { render, screen } from "@testing-library/angular";

import { type MonthSummary } from "../../../../core/models";
import {
	summaryFixture,
	summarySectionFixture
} from "../../testing/month-fixtures";
import { FlowBar } from "./flow-bar";

describe("FlowBar", () => {
	async function renderBar(summary: MonthSummary) {
		const { container } = await render(FlowBar, { inputs: { summary } });
		return container as HTMLElement;
	}

	it("draws one segment per counted expense section and the free part", async () => {
		const container = await renderBar(
			summaryFixture({
				sections: [
					summarySectionFixture({
						id: "work",
						name: "Trabajo",
						type: "income",
						percentOfIncome: 100
					}),
					summarySectionFixture({
						id: "home",
						name: "Hogar",
						percentOfIncome: 18.3
					}),
					summarySectionFixture({
						id: "bank",
						name: "Banco",
						percentOfIncome: 0.4
					}),
					summarySectionFixture({
						id: "services",
						name: "Servicios",
						countsInTotal: false,
						percentOfIncome: 2.6
					}),
					summarySectionFixture({
						id: "empty",
						name: "Vacía",
						percentOfIncome: 0
					})
				],
				balancePercentOfIncome: 81.3
			})
		);

		const bar = screen.getByRole("img");
		expect(bar).toHaveAccessibleName(
			"Adónde va lo que entra: Hogar 18,3%, Banco <1%, libre 81,3%."
		);
		const segments = Array.from(bar.children) as HTMLElement[];
		expect(segments.map(segment => segment.style.flexGrow)).toEqual([
			"18.3",
			"0.4",
			"81.3"
		]);
		expect(
			Array.from(container.querySelectorAll("li")).map(item =>
				item.textContent?.replace(/\s+/g, " ").trim()
			)
		).toEqual(["Hogar 18,3%", "Banco <1%", "Libre 81,3%"]);
	});

	it("leaves out the free segment when the month spends more than it earns", async () => {
		await renderBar(
			summaryFixture({
				sections: [
					summarySectionFixture({
						name: "Hogar",
						percentOfIncome: 120
					})
				],
				balancePercentOfIncome: -20
			})
		);

		expect(screen.getByRole("img").children).toHaveLength(1);
		expect(screen.getByRole("img")).toHaveAccessibleName(
			"Adónde va lo que entra: Hogar 120%, libre -20%."
		);
	});

	it("explains why there is no bar when nothing comes in", async () => {
		await renderBar(
			summaryFixture({
				sections: [summarySectionFixture({ percentOfIncome: null })],
				balancePercentOfIncome: null
			})
		);

		expect(screen.queryByRole("img")).not.toBeInTheDocument();
		expect(
			screen.getByText(/No hay ingresos que sumen al total este mes/)
		).toBeInTheDocument();
	});
});
