import "@testing-library/jest-dom/vitest";

import { Component, signal } from "@angular/core";
import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";
import {
	NgpDatePicker,
	NgpDatePickerCell,
	NgpDatePickerCellRender,
	NgpDatePickerDateButton,
	NgpDatePickerGrid,
	NgpDatePickerLabel,
	NgpDatePickerNextMonth,
	NgpDatePickerPreviousMonth
} from "ng-primitives/date-picker";

import { UiCalendarFixedWeeks } from "./ui-calendar-fixed-weeks";

@Component({
	imports: [
		NgpDatePicker,
		NgpDatePickerCell,
		NgpDatePickerCellRender,
		NgpDatePickerDateButton,
		NgpDatePickerGrid,
		NgpDatePickerLabel,
		NgpDatePickerNextMonth,
		NgpDatePickerPreviousMonth,
		UiCalendarFixedWeeks
	],
	template: `<div
		ngpDatePicker
		[ngpDatePickerFirstDayOfWeek]="firstDayOfWeek()"
		[ngpDatePickerFocusedDate]="focused()"
		(ngpDatePickerFocusedDateChange)="focused.set($event)"
		(ngpDatePickerDateChange)="picked.push($event)"
	>
		<button type="button" ngpDatePickerPreviousMonth>Previous</button>
		<h2 ngpDatePickerLabel>{{ focused().toISOString() }}</h2>
		<button type="button" ngpDatePickerNextMonth>Next</button>
		<table ngpDatePickerGrid>
			<tbody>
				<tr *uiCalendarFixedWeeks>
					<td *ngpDatePickerCellRender="let date" ngpDatePickerCell>
						<button
							ngpDatePickerDateButton
							type="button"
							[attr.data-iso]="iso(date)"
						>
							{{ date.getDate() }}
						</button>
					</td>
				</tr>
			</tbody>
		</table>
	</div>`
})
class Host {
	readonly focused = signal(new Date(2026, 1, 10));
	readonly firstDayOfWeek = signal<1 | 7>(1);
	readonly picked: Date[] = [];

	iso(date: Date) {
		return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
	}
}

const MS_PER_DAY = 86_400_000;

describe("UiCalendarFixedWeeks", () => {
	async function renderGrid(month: Date, firstDayOfWeek: 1 | 7 = 1) {
		const result = await render(Host);
		const host = result.fixture.componentInstance;
		host.focused.set(month);
		host.firstDayOfWeek.set(firstDayOfWeek);
		result.fixture.detectChanges();
		await result.fixture.whenStable();
		return { host, fixture: result.fixture, user: userEvent.setup() };
	}

	function rows() {
		return within(screen.getByRole("grid")).getAllByRole("row", {
			hidden: true
		});
	}

	function dayIsos() {
		return within(screen.getByRole("grid"))
			.getAllByRole("button", { hidden: true })
			.map(button => button.getAttribute("data-iso") as string);
	}

	function toDate(iso: string) {
		const [year, month, day] = iso.split("-").map(Number);
		return new Date(year, month - 1, day);
	}

	function expectFixedGrid() {
		expect(rows()).toHaveLength(6);
		const isos = dayIsos();
		expect(isos).toHaveLength(42);
		expect(new Set(isos).size).toBe(42);
		const dates = isos.map(toDate);
		for (let index = 1; index < dates.length; index++) {
			const gap = Math.round(
				(dates[index].getTime() - dates[index - 1].getTime()) /
					MS_PER_DAY
			);
			expect(gap).toBe(1);
		}
		return dates;
	}

	function expectEveryRowHasSevenDays() {
		for (const row of rows()) {
			expect(within(row).getAllByRole("button")).toHaveLength(7);
		}
	}

	it("fills February 2026, which naturally spans 4 weeks", async () => {
		await renderGrid(new Date(2026, 1, 10), 7);

		const dates = expectFixedGrid();
		expectEveryRowHasSevenDays();
		expect(dates[0]).toEqual(new Date(2026, 1, 1));
		expect(dates[41]).toEqual(new Date(2026, 2, 14));
	});

	it("fills February 2026 from the Monday that precedes it", async () => {
		await renderGrid(new Date(2026, 1, 10), 1);

		const dates = expectFixedGrid();
		expect(dates[0]).toEqual(new Date(2026, 0, 26));
		expect(dates[41]).toEqual(new Date(2026, 2, 8));
	});

	it("fills a month that naturally spans 5 weeks", async () => {
		const { fixture } = await renderGrid(new Date(2026, 3, 15));

		const dates = expectFixedGrid();
		expect(dates[0]).toEqual(new Date(2026, 2, 30));
		expect(dates[41]).toEqual(new Date(2026, 4, 10));
		expect(fixture.nativeElement.querySelectorAll("tr")).toHaveLength(6);
	});

	it("fills a month that naturally spans 6 weeks", async () => {
		await renderGrid(new Date(2026, 7, 15));

		const dates = expectFixedGrid();
		expect(dates[0]).toEqual(new Date(2026, 6, 27));
		expect(dates[41]).toEqual(new Date(2026, 8, 6));
	});

	it("fills a leap February", async () => {
		await renderGrid(new Date(2028, 1, 29));

		const dates = expectFixedGrid();
		expect(dates[0]).toEqual(new Date(2028, 0, 31));
		expect(
			dates.some(
				date => date.getTime() === new Date(2028, 1, 29).getTime()
			)
		).toBe(true);
	});

	it("crosses from December into January", async () => {
		await renderGrid(new Date(2026, 11, 20));

		const dates = expectFixedGrid();
		expect(dates[0]).toEqual(new Date(2026, 10, 30));
		expect(dates[41]).toEqual(new Date(2027, 0, 10));
	});

	it("starts every row on Monday when the week starts on Monday", async () => {
		await renderGrid(new Date(2026, 5, 15), 1);

		for (const row of rows()) {
			const first = within(row).getAllByRole("button")[0];
			expect(
				toDate(first.getAttribute("data-iso") as string).getDay()
			).toBe(1);
		}
	});

	it("starts every row on Sunday when the week starts on Sunday", async () => {
		await renderGrid(new Date(2026, 5, 15), 7);

		expectFixedGrid();
		for (const row of rows()) {
			const first = within(row).getAllByRole("button")[0];
			expect(
				toDate(first.getAttribute("data-iso") as string).getDay()
			).toBe(0);
		}
	});

	it("keeps six rows when the first day of the week changes", async () => {
		const { host, fixture } = await renderGrid(new Date(2026, 1, 10), 1);

		host.firstDayOfWeek.set(7);
		fixture.detectChanges();
		await fixture.whenStable();

		const dates = expectFixedGrid();
		expect(dates[0]).toEqual(new Date(2026, 1, 1));
	});

	it("survives rapid, repeated month changes", async () => {
		const { user, fixture } = await renderGrid(new Date(2026, 1, 10));
		const next = screen.getByRole("button", { name: "Next" });
		const previous = screen.getByRole("button", { name: "Previous" });

		for (let index = 0; index < 14; index++) {
			await user.dblClick(next);
			fixture.detectChanges();
			expectFixedGrid();
		}
		for (let index = 0; index < 30; index++) {
			await user.click(previous);
			fixture.detectChanges();
			expectFixedGrid();
		}
		expect(rows()).toHaveLength(6);
	});

	it("moves focus into the next month with the arrow keys", async () => {
		const { host, fixture, user } = await renderGrid(new Date(2026, 1, 28));
		const lastFebruaryDay = screen
			.getAllByRole("button")
			.find(
				button => button.getAttribute("data-iso") === "2026-2-28"
			) as HTMLElement;

		lastFebruaryDay.focus();
		await user.keyboard("{ArrowRight}");
		fixture.detectChanges();
		await fixture.whenStable();

		expect(host.focused().getMonth()).toBe(2);
		expect(host.focused().getDate()).toBe(1);
		expectFixedGrid();
	});

	it("moves down across the month boundary with the arrow keys", async () => {
		const { host, fixture, user } = await renderGrid(new Date(2026, 1, 25));
		const day = screen
			.getAllByRole("button")
			.find(
				button => button.getAttribute("data-iso") === "2026-2-25"
			) as HTMLElement;

		day.focus();
		await user.keyboard("{ArrowDown}");
		fixture.detectChanges();
		await fixture.whenStable();

		expect(host.focused().getMonth()).toBe(2);
		expect(host.focused().getDate()).toBe(4);
		expectFixedGrid();
	});

	it("selects a day of the next month when it is clicked", async () => {
		const { host, fixture, user } = await renderGrid(new Date(2026, 1, 10));
		const march = screen
			.getAllByRole("button")
			.find(
				button => button.getAttribute("data-iso") === "2026-3-3"
			) as HTMLElement;

		await user.click(march);
		fixture.detectChanges();
		await fixture.whenStable();

		expect(host.picked).toHaveLength(1);
		expect(host.picked[0]).toEqual(new Date(2026, 2, 3));
		expectFixedGrid();
	});

	it("does not duplicate selection on a double click", async () => {
		const { host, fixture, user } = await renderGrid(new Date(2026, 1, 10));
		const march = screen
			.getAllByRole("button")
			.find(
				button => button.getAttribute("data-iso") === "2026-3-3"
			) as HTMLElement;

		await user.dblClick(march);
		fixture.detectChanges();

		expect(
			host.picked.every(
				date => date.getTime() === new Date(2026, 2, 3).getTime()
			)
		).toBe(true);
		expectFixedGrid();
	});
});
