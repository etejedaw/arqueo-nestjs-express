import { screen, within } from "@testing-library/angular";
import { type UserEvent } from "@testing-library/user-event";

import {
	formatDayLabel,
	formatMonthLabel,
	parseDateValue
} from "./date-picker-value";

function shownMonthLabel(grid: HTMLElement) {
	const headingId = grid.getAttribute("aria-labelledby") ?? "";
	return document.getElementById(headingId)?.textContent?.trim();
}

async function showMonthOf(user: Pick<UserEvent, "click">, target: Date) {
	const grid = await screen.findByRole("grid");
	const monthLabel = formatMonthLabel(target);
	if (shownMonthLabel(grid) === monthLabel) {
		return;
	}
	const panel = grid.closest<HTMLElement>("ui-calendar-panel");
	if (!panel) {
		throw new Error("The calendar is not inside ui-calendar-panel");
	}
	const calendar = within(panel);
	await user.click(
		calendar.getByRole("button", { name: /^Elegir mes y año/ })
	);
	const years = await calendar.findByRole("group", { name: "Año" });
	await user.click(
		within(years).getByRole("button", {
			name: String(target.getFullYear())
		})
	);
	await user.click(await calendar.findByRole("button", { name: monthLabel }));
	await calendar.findByRole("grid", { name: monthLabel });
}

export async function pickCalendarDate(
	user: Pick<UserEvent, "click">,
	trigger: HTMLElement,
	value: string
) {
	const target = parseDateValue(value);
	if (!target) {
		throw new Error(`Not a calendar day: ${value}`);
	}
	await user.click(trigger);
	await showMonthOf(user, target);
	await user.click(
		within(screen.getByRole("grid")).getByRole("button", {
			name: new RegExp(`^${formatDayLabel(target)}`)
		})
	);
}
