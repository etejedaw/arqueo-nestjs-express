import "@testing-library/jest-dom/vitest";

import { render, screen, within } from "@testing-library/angular";

import { provideAppLocale } from "../../../../core/locale/app-locale";
import { type ContactSummaryLine } from "../../../../core/models";
import { summaryFixture } from "../../testing/contact-summary-fixtures";
import { SummaryLine } from "./summary-line";

describe("SummaryLine", () => {
	async function renderLine(line: ContactSummaryLine) {
		await render(SummaryLine, {
			providers: [provideAppLocale()],
			inputs: { line }
		});
	}

	const [installment, debt] = summaryFixture().owed.lines;

	it("shows the number of the installment and its section", async () => {
		await renderLine(installment);

		expect(screen.getByText("(3/8)")).toBeInTheDocument();
		expect(screen.getByText("cuota 3 de 8")).toBeInTheDocument();
		expect(screen.getByText("Otros")).toBeInTheDocument();
		expect(screen.getByText("$210.000")).toBeInTheDocument();
		expect(screen.queryByRole("list")).not.toBeInTheDocument();
	});

	it("details the items of a debt", async () => {
		await renderLine(debt);

		const detail = within(
			screen.getByRole("list", { name: "Detalle de Deuda Prici" })
		);
		expect(detail.getByText("Farmacia")).toBeInTheDocument();
		expect(detail.getByText("$35.000")).toBeInTheDocument();
		expect(detail.getByText(/^0?3.dic/)).toBeInTheDocument();
	});
});
