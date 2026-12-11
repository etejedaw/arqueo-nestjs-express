import "@testing-library/jest-dom/vitest";

import { render, screen } from "@testing-library/angular";

import { MonthSkeleton } from "./month-skeleton";

describe("MonthSkeleton", () => {
	it("draws the shape of the month for sighted users and announces the load", async () => {
		const { container } = await render(MonthSkeleton);

		expect(
			container.querySelectorAll("ui-skeleton").length
		).toBeGreaterThan(20);
		expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
		expect(screen.getByRole("status")).toHaveTextContent("Cargando el mes");
	});
});
