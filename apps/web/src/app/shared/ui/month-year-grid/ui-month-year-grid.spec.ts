import "@testing-library/jest-dom/vitest";

import { Component, signal, viewChild } from "@angular/core";
import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { UiMonthYearGrid } from "./ui-month-year-grid";

@Component({
	imports: [UiMonthYearGrid],
	template: `<ui-month-year-grid
		[month]="month()"
		[min]="min()"
		[max]="max()"
		(yearChosen)="chooseYear($event)"
		(monthChosen)="months.push($event)"
	/>`
})
class Host {
	readonly month = signal(new Date(2026, 11, 8));
	readonly min = signal<Date | null>(null);
	readonly max = signal<Date | null>(null);
	readonly grid = viewChild.required(UiMonthYearGrid);
	readonly years: Date[] = [];
	readonly months: Date[] = [];

	chooseYear(date: Date) {
		this.years.push(date);
		this.month.set(date);
	}
}

describe("UiMonthYearGrid", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 8, 10, 0));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	async function renderGrid(
		setup: Partial<{ month: Date; min: Date; max: Date }> = {}
	) {
		const { fixture } = await render(Host);
		const host = fixture.componentInstance;
		if (setup.month) {
			host.month.set(setup.month);
		}
		host.min.set(setup.min ?? null);
		host.max.set(setup.max ?? null);
		fixture.detectChanges();
		await fixture.whenStable();
		return { host, fixture, user: userEvent.setup() };
	}

	function years() {
		return within(screen.getByRole("group", { name: "Año" }));
	}

	function months() {
		return within(screen.getByRole("group", { name: "Mes" }));
	}

	it("lists the years from 2000 to five years ahead and marks the shown one", async () => {
		await renderGrid();

		const buttons = years().getAllByRole("button");
		expect(buttons[0]).toHaveTextContent("2000");
		expect(buttons.at(-1)).toHaveTextContent("2031");
		expect(years().getByRole("button", { name: "2026" })).toHaveAttribute(
			"aria-pressed",
			"true"
		);
	});

	it("names the months in Spanish with their year", async () => {
		await renderGrid();

		expect(
			months().getByRole("button", { name: "Diciembre de 2026" })
		).toHaveTextContent("Dic");
		expect(
			months().getByRole("button", { name: "Diciembre de 2026" })
		).toHaveAttribute("aria-pressed", "true");
	});

	it("emits the same day in the chosen year and month, kept inside the month", async () => {
		const { host, user } = await renderGrid({
			month: new Date(2024, 0, 31)
		});

		await user.click(years().getByRole("button", { name: "2025" }));
		await user.click(
			months().getByRole("button", { name: "Febrero de 2025" })
		);

		expect(host.years).toEqual([new Date(2025, 0, 31)]);
		expect(host.months).toEqual([new Date(2025, 1, 28)]);
	});

	it("disables the years and months outside the bounds", async () => {
		await renderGrid({
			min: new Date(2026, 3, 10),
			max: new Date(2027, 1, 5)
		});

		expect(years().getAllByRole("button")).toHaveLength(2);
		expect(
			months().getByRole("button", { name: "Marzo de 2026" })
		).toBeDisabled();
		expect(
			months().getByRole("button", { name: "Abril de 2026" })
		).toBeEnabled();
	});

	it("moves the focus by rows with the arrow keys", async () => {
		const { host, user } = await renderGrid();

		host.grid().focusShownMonth();
		expect(
			months().getByRole("button", { name: "Diciembre de 2026" })
		).toHaveFocus();
		await user.keyboard("{ArrowUp}");

		expect(
			months().getByRole("button", { name: "Agosto de 2026" })
		).toHaveFocus();
	});
});
