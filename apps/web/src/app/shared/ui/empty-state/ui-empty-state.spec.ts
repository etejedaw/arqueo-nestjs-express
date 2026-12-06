import "@testing-library/jest-dom/vitest";

import { render, screen } from "@testing-library/angular";

import { UiEmptyState } from "./ui-empty-state";

describe("UiEmptyState", () => {
	it("titles the region and explains it with the hint", async () => {
		await render(UiEmptyState, {
			inputs: {
				icon: "calendar_month",
				heading: "Aquí vas a ver tus meses",
				hint: "Todavía no hay meses."
			}
		});

		expect(
			screen.getByRole("region", { name: "Aquí vas a ver tus meses" })
		).toBeInTheDocument();
		expect(
			screen.getByRole("heading", {
				level: 2,
				name: "Aquí vas a ver tus meses"
			})
		).toBeInTheDocument();
		expect(screen.getByText("Todavía no hay meses.")).toBeInTheDocument();
	});

	it("leaves the hint out when there is none and hides the icon", async () => {
		const { container } = await render(UiEmptyState, {
			inputs: { icon: "inbox", heading: "Nada por aquí" }
		});

		expect(container.querySelector("p")).toBeNull();
		expect(
			container.querySelector(".material-icons")?.closest("[aria-hidden]")
		).toHaveAttribute("aria-hidden", "true");
	});
});
