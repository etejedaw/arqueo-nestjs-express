import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import {
	ApplicationRef,
	ChangeDetectionStrategy,
	Component
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { RouterOutlet } from "@angular/router";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { provideAppLocale } from "../../core/locale/app-locale";
import { type ContactSummary } from "../../core/models";
import { UiToastContainer } from "../../shared/ui";
import { ContactSummaryPage } from "./contact-summary-page/contact-summary-page";
import { MonthContactsPage } from "./month-contacts-page/month-contacts-page";
import { PRICI_ID, summaryFixture } from "./testing/contact-summary-fixtures";

@Component({
	selector: "app-contact-summary-host",
	imports: [RouterOutlet, UiToastContainer],
	template: `<router-outlet /><ui-toast-container />`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class ContactSummaryHost {}

const MONTH_URL = "/v1/periods/2026/12";
const LIST_PATH = "/months/2026/12/contacts";
const SUMMARY_PATH = `${LIST_PATH}/${PRICI_ID}`;

describe("Contact summary interaction", () => {
	let httpTesting: HttpTestingController;
	let stored: ContactSummary | null;
	let monthExists: boolean;
	let serverDown: boolean;
	let sentBodies: unknown[];
	let deletedIds: string[];

	beforeEach(() => {
		stored = summaryFixture();
		monthExists = true;
		serverDown = false;
		sentBodies = [];
		deletedIds = [];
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
		answerPending();
		httpTesting.verify();
		vi.unstubAllGlobals();
	});

	function failure(req: TestRequest, status: number, code: string) {
		req.flush(
			{ statusCode: status, code, message: code },
			{ status, statusText: code }
		);
	}

	function recalculate(summary: ContactSummary) {
		const { adjustments, shared, owed } = summary;
		adjustments.subtotal = adjustments.lines.reduce(
			(sum, line) => sum + line.amount,
			0
		);
		summary.total = shared.subtotal + owed.subtotal + adjustments.subtotal;
	}

	function answer(req: TestRequest) {
		const { method, url, body } = req.request;
		if (serverDown) {
			return failure(req, 500, "INTERNAL_ERROR");
		}
		if (!monthExists) {
			return failure(req, 404, "PERIOD_NOT_FOUND");
		}
		if (method === "GET" && url === `${MONTH_URL}/contact-summaries`) {
			return req.flush(
				stored ? [{ contact: stored.contact, total: stored.total }] : []
			);
		}
		if (
			method === "GET" &&
			url === `${MONTH_URL}/contacts/${PRICI_ID}/summary`
		) {
			return stored
				? req.flush(structuredClone(stored))
				: failure(req, 404, "CONTACT_NOT_FOUND");
		}
		if (stored && method === "POST" && url === `${MONTH_URL}/adjustments`) {
			sentBodies.push(body);
			const created = {
				id: "a-new",
				description: body.description,
				amount: body.amount,
				sortOrder: 1
			};
			stored.adjustments.lines.push(created);
			recalculate(stored);
			return req.flush(created, { status: 201, statusText: "Created" });
		}
		const id = url.split(`${MONTH_URL}/adjustments/`)[1];
		const target = stored?.adjustments.lines.find(line => line.id === id);
		if (stored && target && method === "PATCH") {
			sentBodies.push(body);
			Object.assign(target, body);
			recalculate(stored);
			return req.flush(target);
		}
		if (stored && target && method === "DELETE") {
			deletedIds.push(id);
			stored.adjustments.lines = stored.adjustments.lines.filter(
				line => line !== target
			);
			recalculate(stored);
			return req.flush(null, { status: 204, statusText: "No Content" });
		}
		throw new Error(`Unexpected request: ${method} ${url}`);
	}

	function answerPending() {
		let pending = httpTesting.match(() => true);
		while (pending.length > 0) {
			pending.filter(req => !req.cancelled).forEach(answer);
			pending = httpTesting.match(() => true);
		}
	}

	function untilVisible(assertion: () => void) {
		return waitFor(() => {
			answerPending();
			assertion();
		});
	}

	async function open(path: string) {
		const { fixture } = await render(ContactSummaryHost, {
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideAppLocale()
			],
			routes: [
				{
					path: "months/:year/:month/contacts",
					component: MonthContactsPage
				},
				{
					path: "months/:year/:month/contacts/:contactId",
					component: ContactSummaryPage
				}
			],
			initialRoute: path
		});
		TestBed.inject(ApplicationRef).components.push(fixture.componentRef);
		httpTesting = TestBed.inject(HttpTestingController);
		return userEvent.setup();
	}

	function group(name: string) {
		return within(screen.getByRole("region", { name }));
	}

	it("goes from the contacts of the month to the summary of one of them", async () => {
		const user = await open(LIST_PATH);
		expect(screen.getByRole("status")).toHaveTextContent(
			"Cargando los contactos"
		);
		await untilVisible(() =>
			expect(
				screen.getByRole("link", { name: /Prici.*\$810\.000/ })
			).toBeInTheDocument()
		);
		expect(
			screen.getByRole("link", { name: "Volver a diciembre 2026" })
		).toHaveAttribute("href", "/months/2026/12");

		await user.click(screen.getByRole("link", { name: /Prici/ }));
		await untilVisible(() =>
			expect(
				screen.getByRole("heading", { level: 1, name: "Prici" })
			).toBeInTheDocument()
		);

		expect(screen.getByText("$810.000")).toBeInTheDocument();
		expect(
			group("Gastos compartidos").getByText("Arriendo")
		).toBeInTheDocument();
		expect(group("Me debe").getByText("$245.000")).toBeInTheDocument();
		expect(group("Me debe").getByText("(3/8)")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Contactos de diciembre 2026" })
		).toHaveAttribute("href", LIST_PATH);
	});

	it("adds, edits and deletes an adjustment and refreshes the total", async () => {
		const user = await open(SUMMARY_PATH);
		await untilVisible(() =>
			expect(
				screen.getByRole("button", { name: "Agregar ajuste" })
			).toBeInTheDocument()
		);

		await user.click(
			screen.getByRole("button", { name: "Agregar ajuste" })
		);
		let dialog = within(
			await screen.findByRole("dialog", { name: "Nuevo ajuste" })
		);
		await user.type(dialog.getByLabelText("Monto"), "10000");
		await user.click(dialog.getByRole("radio", { name: "Resta (−)" }));
		await user.type(dialog.getByLabelText("Descripción"), "Abono");
		await user.click(dialog.getByRole("button", { name: "Agregar" }));
		await untilVisible(() =>
			expect(screen.getByText("$800.000")).toBeInTheDocument()
		);

		await user.click(
			screen.getByRole("button", {
				name: "Editar ajuste Abono, −$10.000"
			})
		);
		dialog = within(
			await screen.findByRole("dialog", { name: "Editar ajuste" })
		);
		await user.click(dialog.getByRole("radio", { name: "Suma (+)" }));
		await user.click(
			dialog.getByRole("button", { name: "Guardar cambios" })
		);
		await untilVisible(() =>
			expect(screen.getByText("$820.000")).toBeInTheDocument()
		);

		await user.click(
			screen.getByRole("button", {
				name: "Editar ajuste Abono, +$10.000"
			})
		);
		dialog = within(
			await screen.findByRole("dialog", { name: "Editar ajuste" })
		);
		await user.click(dialog.getByRole("button", { name: "Eliminar" }));
		await user.click(
			await dialog.findByRole("button", { name: "Sí, eliminar ajuste" })
		);
		await untilVisible(() =>
			expect(screen.getByText("$810.000")).toBeInTheDocument()
		);

		expect(sentBodies).toEqual([
			{ contactId: PRICI_ID, description: "Abono", amount: -10000 },
			{ amount: 10000 }
		]);
		expect(deletedIds).toEqual(["a-new"]);
	});

	it("marks a deactivated contact and does not offer new adjustments", async () => {
		stored = summaryFixture({
			contact: {
				id: PRICI_ID,
				name: "Prici",
				deletedAt: "2026-12-10T12:00:00.000Z"
			}
		});
		await open(SUMMARY_PATH);

		await untilVisible(() =>
			expect(screen.getByText("Desactivado")).toBeInTheDocument()
		);
		expect(
			screen.queryByRole("button", { name: "Agregar ajuste" })
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /Editar ajuste Remanente/ })
		).toBeInTheDocument();
	});

	it("explains the empty groups of a contact without movements", async () => {
		stored = summaryFixture({
			shared: { lines: [], subtotal: 0 },
			owed: { lines: [], subtotal: 0 },
			adjustments: { lines: [], subtotal: 0 },
			total: 0
		});
		await open(SUMMARY_PATH);

		await untilVisible(() =>
			expect(
				screen.getByText("No hay gastos compartidos este mes.")
			).toBeInTheDocument()
		);
		expect(
			screen.getByText("No me debe nada este mes.")
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Agregar ajuste" })
		).toBeInTheDocument();
	});

	it("explains what shows up in a month without contacts", async () => {
		stored = null;
		await open(LIST_PATH);

		await untilVisible(() =>
			expect(
				screen.getByRole("heading", {
					name: "Sin contactos en diciembre 2026"
				})
			).toBeInTheDocument()
		);
		expect(
			screen.getByText(/a los que les asignas filas o ajustes/)
		).toBeInTheDocument();
	});

	it("sends to the month when it does not exist yet", async () => {
		monthExists = false;
		await open(LIST_PATH);

		await untilVisible(() =>
			expect(
				screen.getByRole("link", { name: "Ir a diciembre 2026" })
			).toHaveAttribute("href", "/months/2026/12")
		);
	});

	it("sends to the contacts of the month when the contact does not exist", async () => {
		stored = null;
		await open(SUMMARY_PATH);

		await untilVisible(() =>
			expect(
				screen.getByRole("heading", { name: "Este contacto no existe" })
			).toBeInTheDocument()
		);
		expect(
			screen.getByRole("link", {
				name: "Ver los contactos de diciembre 2026"
			})
		).toHaveAttribute("href", LIST_PATH);
	});

	it("offers a retry when the server fails", async () => {
		serverDown = true;
		const user = await open(SUMMARY_PATH);
		await untilVisible(() =>
			expect(
				screen.getByRole("button", { name: "Reintentar" })
			).toBeInTheDocument()
		);

		serverDown = false;
		await user.click(screen.getByRole("button", { name: "Reintentar" }));
		await untilVisible(() =>
			expect(screen.getByText("$810.000")).toBeInTheDocument()
		);
	});
});
