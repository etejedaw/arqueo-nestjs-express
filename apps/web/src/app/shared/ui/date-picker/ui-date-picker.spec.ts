import "@testing-library/jest-dom/vitest";

import { Component, signal } from "@angular/core";
import { form, FormField, required } from "@angular/forms/signals";
import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { ViewportService } from "../../../core/services/viewport";
import { UiDatePicker } from "./ui-date-picker";
import { pickCalendarDate } from "./ui-date-picker.testing";

@Component({
	imports: [UiDatePicker],
	template: `<ui-date-picker
		label="Fecha"
		triggerId="item-date"
		[minDate]="min()"
		[maxDate]="max()"
		[clearable]="clearable()"
		[invalid]="invalid()"
		[describedBy]="describedBy()"
		[(value)]="value"
		(valueChange)="changes.push($event)"
		(touch)="touches = touches + 1"
	/>`
})
class Host {
	readonly value = signal("");
	readonly min = signal<string | null>(null);
	readonly max = signal<string | null>(null);
	readonly clearable = signal(false);
	readonly invalid = signal(false);
	readonly describedBy = signal<string | null>(null);
	readonly changes: string[] = [];
	touches = 0;
}

@Component({
	imports: [UiDatePicker, FormField],
	template: `<ui-date-picker label="Fecha" [formField]="form.date" />
		<p>Tocado: {{ form.date().touched() }}</p>`
})
class FormHost {
	readonly model = signal({ date: "2026-12-08" });
	readonly form = form(this.model, path => {
		required(path.date, { message: "Elige una fecha." });
	});
}

describe("UiDatePicker", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 8, 10, 0));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	async function renderPicker(
		setup: Partial<{
			value: string;
			min: string;
			max: string;
			clearable: boolean;
			invalid: boolean;
			describedBy: string;
			mobile: boolean;
		}> = {}
	) {
		const result = await render(Host, {
			providers: [
				{
					provide: ViewportService,
					useValue: { isMobile: signal(setup.mobile ?? false) }
				}
			]
		});
		const host = result.fixture.componentInstance;
		if (setup.value !== undefined) {
			host.value.set(setup.value);
		}
		host.min.set(setup.min ?? null);
		host.max.set(setup.max ?? null);
		host.clearable.set(setup.clearable ?? false);
		host.invalid.set(setup.invalid ?? false);
		host.describedBy.set(setup.describedBy ?? null);
		result.fixture.detectChanges();
		const user = userEvent.setup();
		return {
			user,
			host,
			fixture: result.fixture,
			open: async () => {
				await user.click(trigger());
				await result.fixture.whenStable();
			}
		};
	}

	function trigger() {
		return screen.getByRole("button", { name: /^Fecha:/ });
	}

	function day(name: string) {
		return within(screen.getByRole("grid")).getByRole("button", { name });
	}

	it("shows the placeholder when there is no value", async () => {
		await renderPicker();

		expect(trigger()).toHaveAccessibleName("Fecha: Elegir fecha");
		expect(trigger()).toHaveAttribute("id", "item-date");
	});

	it("formats the date in Spanish", async () => {
		await renderPicker({ value: "2026-12-03" });

		expect(trigger()).toHaveAccessibleName("Fecha: 3 dic 2026");
	});

	it.each(["not-a-date", "2026-02-31", "03/12/2026"])(
		"treats the garbage value %s as empty",
		async value => {
			await renderPicker({ value });

			expect(trigger()).toHaveAccessibleName("Fecha: Elegir fecha");
		}
	);

	it("marks the trigger invalid and links the error", async () => {
		await renderPicker({ invalid: true, describedBy: "date-error" });

		expect(trigger()).toHaveAttribute("aria-invalid", "true");
		expect(trigger()).toHaveAttribute("aria-describedby", "date-error");
	});

	it("starts the weeks on Monday", async () => {
		const { open } = await renderPicker();

		await open();

		const headers = within(screen.getByRole("grid"))
			.getAllByRole("columnheader")
			.map(header => header.getAttribute("abbr"));
		expect(headers[0]).toBe("lunes");
		expect(headers[6]).toBe("domingo");
	});

	it("opens on the selected month and focuses the selected day", async () => {
		const { open } = await renderPicker({ value: "2026-08-15" });

		await open();

		expect(screen.getByText("Agosto de 2026")).toBeInTheDocument();
		expect(day("sábado, 15 de agosto de 2026")).toHaveFocus();
	});

	it("opens on today when empty and names it", async () => {
		const { open } = await renderPicker();

		await open();

		expect(day("martes, 8 de diciembre de 2026, hoy")).toHaveFocus();
	});

	it("picks a day, closes and returns focus to the trigger", async () => {
		const { open, user, host } = await renderPicker();

		await open();
		await user.click(day("viernes, 18 de diciembre de 2026"));

		expect(host.value()).toBe("2026-12-18");
		expect(host.changes).toEqual(["2026-12-18"]);
		expect(screen.queryByRole("grid")).not.toBeInTheDocument();
		expect(trigger()).toHaveFocus();
		expect(host.touches).toBe(1);
	});

	it("moves with the arrow keys and picks with Enter", async () => {
		const { open, user, host } = await renderPicker({
			value: "2026-12-08"
		});

		await open();
		await user.keyboard("{ArrowRight}{ArrowDown}{Enter}");

		expect(host.value()).toBe("2026-12-16");
	});

	it("jumps to another year and month from the title", async () => {
		const { user, host } = await renderPicker({ value: "2026-12-08" });

		await pickCalendarDate(user, trigger(), "2025-03-14");

		expect(host.value()).toBe("2025-03-14");
	});

	it("picks today from the footer", async () => {
		const { open, user, host } = await renderPicker({
			value: "2026-01-02"
		});

		await open();
		await user.click(screen.getByRole("button", { name: "Hoy" }));

		expect(host.value()).toBe("2026-12-08");
	});

	it("clears the value when clearable", async () => {
		const { user, host } = await renderPicker({
			value: "2026-12-03",
			clearable: true
		});

		await user.click(screen.getByRole("button", { name: "Borrar Fecha" }));

		expect(host.value()).toBe("");
		expect(trigger()).toHaveAccessibleName("Fecha: Elegir fecha");
	});

	it("disables the days outside the bounds", async () => {
		const { open } = await renderPicker({
			value: "2026-12-10",
			min: "2026-12-05",
			max: "2026-12-20"
		});

		await open();

		expect(day("viernes, 4 de diciembre de 2026")).toBeDisabled();
		expect(day("lunes, 21 de diciembre de 2026")).toBeDisabled();
		expect(day("sábado, 5 de diciembre de 2026")).toBeEnabled();
	});

	it("opens the calendar in a bottom sheet on mobile", async () => {
		const { open, user, host } = await renderPicker({ mobile: true });

		await open();
		const sheet = screen.getByRole("dialog", { name: "Fecha" });
		await user.click(
			within(sheet).getByRole("button", {
				name: "jueves, 10 de diciembre de 2026"
			})
		);

		expect(host.value()).toBe("2026-12-10");
		expect(
			screen.queryByRole("dialog", { name: "Fecha" })
		).not.toBeInTheDocument();
	});

	it("works as a signal forms control and reports the touch", async () => {
		const user = userEvent.setup();
		const { fixture } = await render(FormHost, {
			providers: [
				{
					provide: ViewportService,
					useValue: { isMobile: signal(false) }
				}
			]
		});

		expect(trigger()).toHaveAccessibleName("Fecha: 8 dic 2026");
		await user.click(trigger());
		await fixture.whenStable();
		await user.click(day("miércoles, 9 de diciembre de 2026"));

		expect(fixture.componentInstance.model().date).toBe("2026-12-09");
		expect(await screen.findByText("Tocado: true")).toBeInTheDocument();
	});
});
