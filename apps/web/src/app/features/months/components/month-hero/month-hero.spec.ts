import "@testing-library/jest-dom/vitest";

import { render, screen } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { provideAppLocale } from "../../../../core/locale/app-locale";
import { summaryFixture } from "../../testing/month-fixtures";
import { MonthHero } from "./month-hero";

describe("MonthHero", () => {
	async function renderHero(
		summary = summaryFixture({
			income: 2935000,
			expenses: 1343970,
			balance: 1591030,
			pendingExpenses: 913700,
			balancePercentOfIncome: 54.2
		}),
		canAddRows = true
	) {
		const rowAdded = vi.fn();
		const sectionAdded = vi.fn();
		await render(MonthHero, {
			providers: [provideAppLocale()],
			inputs: { month: { year: 2026, month: 12 }, summary, canAddRows },
			on: { rowAdded, sectionAdded }
		});
		return { rowAdded, sectionAdded };
	}

	it("headlines the balance of the month with what comes in and goes out", async () => {
		await renderHero();

		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
			"Diciembre 2026 · balance: $1.591.030"
		);
		expect(screen.getByText(/contando solo mi parte/)).toHaveTextContent(
			"Entran +$2.935.000 y salen −$1.343.970, contando solo mi parte."
		);
		expect(screen.getByText("Por pagar $913.700")).toBeInTheDocument();
	});

	it("paints a negative balance as money going out", async () => {
		await renderHero(summaryFixture({ balance: -15000 }));

		expect(screen.getByText("$-15.000")).toHaveClass("text-expense");
		expect(screen.getByText("Nada por pagar")).toBeInTheDocument();
	});

	it("offers adding a row and a section", async () => {
		const user = userEvent.setup();
		const { rowAdded, sectionAdded } = await renderHero();

		await user.click(screen.getByRole("button", { name: "Agregar fila" }));
		await user.click(screen.getByRole("button", { name: "Nueva sección" }));

		expect(rowAdded).toHaveBeenCalledOnce();
		expect(sectionAdded).toHaveBeenCalledOnce();
	});

	it("only offers a new section while the month has none", async () => {
		await renderHero(summaryFixture(), false);

		expect(
			screen.queryByRole("button", { name: "Agregar fila" })
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Nueva sección" })
		).toBeInTheDocument();
	});
});
