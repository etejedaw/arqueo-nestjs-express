import "@testing-library/jest-dom/vitest";

import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { provideAppLocale } from "../../../../core/locale/app-locale";
import { type PaidToggle } from "../../inject-paid-toggle";
import { type SectionCard as SectionCardData } from "../../month-view.model";
import {
	rowFixture,
	sectionFixture,
	summarySectionFixture
} from "../../testing/month-fixtures";
import { SectionCard } from "./section-card";

function cardData(extra: Partial<SectionCardData> = {}): SectionCardData {
	return {
		section: sectionFixture({ shareValue: 50 }),
		summary: summarySectionFixture({
			total: 1072820,
			myShare: 536410,
			rowCount: 2,
			paidCount: 1
		}),
		rows: [
			rowFixture({ myShare: 325000, paid: true }),
			rowFixture({
				id: "t-internet",
				description: "Internet",
				amount: 24990,
				myShare: 12495
			})
		],
		contactNames: new Map([["c-prici", "Prici"]]),
		...extra
	};
}

describe("SectionCard", () => {
	beforeEach(() => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({
				matches: false,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	async function renderCard(card = cardData()) {
		const paid: PaidToggle = {
			toggle: vi.fn(),
			isPaid: row => row.paid,
			isSaving: row => row.id === "t-internet"
		};
		const outputs = {
			rowOpened: vi.fn(),
			rowAdded: vi.fn(),
			action: vi.fn()
		};
		await render(SectionCard, {
			providers: [provideAppLocale()],
			inputs: { card, paid },
			on: outputs
		});
		return {
			paid,
			outputs,
			article: within(screen.getByRole("article", { name: "Hogar" }))
		};
	}

	it("shows the paid ring, my share against the total and the share chip", async () => {
		const { article } = await renderCard();

		expect(
			article.getByRole("img", { name: "1 de 2 filas pagadas" })
		).toBeInTheDocument();
		expect(article.getByText("$536.410")).toBeInTheDocument();
		expect(article.getByText("de $1.072.820")).toBeInTheDocument();
		expect(article.getByText("Mi parte 50%")).toBeInTheDocument();
	});

	it("shows only the total when my share is all of it", async () => {
		const { article } = await renderCard(
			cardData({
				section: sectionFixture(),
				summary: summarySectionFixture({ total: 5000, myShare: 5000 }),
				rows: []
			})
		);

		expect(article.getByText("$5.000")).toBeInTheDocument();
		expect(article.queryByText(/^de /)).not.toBeInTheDocument();
		expect(article.queryByText(/Mi parte/)).not.toBeInTheDocument();
	});

	it("dims a section that does not count in the total and says so", async () => {
		await renderCard(
			cardData({
				section: sectionFixture({
					countsInTotal: false,
					shareType: "fixed",
					shareValue: 150000
				})
			})
		);

		const article = screen.getByRole("article", { name: "Hogar" });
		expect(article).toHaveClass("border-dashed");
		expect(
			within(article).getByText("No suma al total")
		).toBeInTheDocument();
		expect(
			within(article).getByText("Mi parte $150.000")
		).toBeInTheDocument();
	});

	it("says who gets the rest and passes the names on to its rows", async () => {
		const { article } = await renderCard(
			cardData({
				section: sectionFixture({
					shareValue: 50,
					defaultContactId: "c-prici"
				}),
				rows: [rowFixture({ contactId: "c-prici" })]
			})
		);

		expect(article.getByText("Resto a Prici")).toBeInTheDocument();
		expect(article.getByText("Prici")).toBeInTheDocument();
	});

	it("still says that the rest is assigned while the name is missing", async () => {
		const { article } = await renderCard(
			cardData({
				section: sectionFixture({ defaultContactId: "c-prici" }),
				contactNames: new Map()
			})
		);

		expect(article.getByText("Resto asignado")).toBeInTheDocument();
	});

	it("toggles a row through the paid toggle and keeps a saving row busy", async () => {
		const user = userEvent.setup();
		const { article, paid } = await renderCard();

		await user.click(
			article.getByRole("checkbox", { name: "Pagado: Arriendo" })
		);

		expect(paid.toggle).toHaveBeenCalledWith(
			expect.objectContaining({ id: "t-rent" }),
			false
		);
		expect(
			article.getByRole("checkbox", { name: "Pagado: Internet" })
		).toHaveAttribute("aria-busy", "true");
	});

	it("opens a row, adds one and forwards the menu actions", async () => {
		const user = userEvent.setup();
		const { article, outputs } = await renderCard();

		await user.click(
			article.getByRole("button", {
				name: /^Editar Internet, \$24\.990(,|$)/
			})
		);
		await user.click(
			article.getByRole("button", { name: "Agregar en Hogar" })
		);
		await user.click(
			article.getByRole("button", { name: "Acciones de Hogar" })
		);
		await user.click(
			await screen.findByRole("menuitem", { name: "Editar sección" })
		);

		expect(outputs.rowOpened).toHaveBeenCalledWith(
			expect.objectContaining({ id: "t-internet" })
		);
		expect(outputs.rowAdded).toHaveBeenCalledOnce();
		expect(outputs.action).toHaveBeenCalledExactlyOnceWith("edit");
	});
});
