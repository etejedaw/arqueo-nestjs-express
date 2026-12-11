import "@testing-library/jest-dom/vitest";

import { render, screen } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { provideAppLocale } from "../../../../core/locale/app-locale";
import { type Transaction } from "../../../../core/models";
import { rowFixture } from "../../testing/month-fixtures";
import { TransactionLine } from "./transaction-line";

describe("TransactionLine", () => {
	async function renderLine(
		row: Transaction,
		inputs: { paid?: boolean; saving?: boolean } = {}
	) {
		const paidChange = vi.fn();
		const opened = vi.fn();
		await render(TransactionLine, {
			providers: [provideAppLocale()],
			inputs: {
				row,
				paid: inputs.paid ?? row.paid,
				saving: inputs.saving ?? false
			},
			on: { paidChange, opened }
		});
		return { paidChange, opened };
	}

	it("shows the description and the amount, and names its editor button", async () => {
		const user = userEvent.setup();
		const { opened } = await renderLine(rowFixture());

		const button = screen.getByRole("button", {
			name: /^Editar Arriendo, \$650\.000(,|$)/
		});
		expect(button).toHaveTextContent("$650.000");
		await user.click(button);

		expect(opened).toHaveBeenCalledOnce();
	});

	it("shows my share only when it differs from the amount", async () => {
		await renderLine(
			rowFixture({
				myShare: 325000,
				series: { id: "x", kind: "recurring", endedAt: null }
			})
		);

		expect(screen.getByText("mía $325.000")).toBeInTheDocument();
		expect(
			screen.getByRole("button", {
				name: "Editar Arriendo, $650.000, mía $325.000, cada mes"
			})
		).toBeInTheDocument();
	});

	it("labels installments, open series, items and notes", async () => {
		await renderLine(
			rowFixture({
				series: { id: "x", kind: "installment", endedAt: null },
				installment: { number: 3, total: 8 },
				items: [
					{
						id: "i1",
						description: "Uno",
						amount: 1,
						shareType: null,
						shareValue: null,
						myShare: 1,
						date: "2026-12-01"
					},
					{
						id: "i2",
						description: "Dos",
						amount: 2,
						shareType: null,
						shareValue: null,
						myShare: 2,
						date: "2026-12-02"
					}
				],
				notes: "Llega con el sueldo"
			})
		);

		expect(screen.getByText("Cuota 3 de 8")).toBeInTheDocument();
		expect(screen.getByText("2 ítems")).toBeInTheDocument();
		expect(screen.getByText("Nota")).toBeInTheDocument();
		expect(screen.queryByText("Cada mes")).not.toBeInTheDocument();
	});

	it("labels an open recurring series but not one that already ended", async () => {
		await renderLine(
			rowFixture({
				series: { id: "x", kind: "recurring", endedAt: null }
			})
		);
		expect(screen.getByText("Cada mes")).toBeInTheDocument();
	});

	it("emits the new paid state from its checkbox", async () => {
		const user = userEvent.setup();
		const { paidChange } = await renderLine(rowFixture());

		await user.click(
			screen.getByRole("checkbox", { name: "Pagado: Arriendo" })
		);

		expect(paidChange).toHaveBeenCalledExactlyOnceWith(true);
	});

	it("crosses out a paid row and blocks the checkbox while it saves", async () => {
		const user = userEvent.setup();
		const { paidChange } = await renderLine(rowFixture({ paid: true }), {
			saving: true
		});

		expect(screen.getByText("Arriendo")).toHaveClass("line-through");
		const checkbox = screen.getByRole("checkbox", {
			name: "Pagado: Arriendo"
		});
		expect(checkbox).toHaveAttribute("aria-checked", "true");
		expect(checkbox).toHaveAttribute("aria-busy", "true");
		await user.click(checkbox);
		expect(paidChange).not.toHaveBeenCalled();
	});
});
