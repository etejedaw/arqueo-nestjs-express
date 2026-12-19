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
import { Router, RouterOutlet } from "@angular/router";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { provideAppLocale } from "../../core/locale/app-locale";
import {
	type Contact,
	type MonthRef,
	type MonthSummary,
	type Period,
	type Section,
	type ShareType,
	type Transaction,
	type TransactionItem
} from "../../core/models";
import { UiToastContainer } from "../../shared/ui";
import { pickCalendarDate } from "../../shared/ui/date-picker/ui-date-picker.testing";
import { MonthPage } from "./month-page/month-page";
import { isMonthPath, monthTitle } from "./month-route";
import { contactFixture } from "./testing/month-fixtures";

@Component({
	selector: "app-months-host",
	imports: [RouterOutlet, UiToastContainer],
	template: `<router-outlet /><ui-toast-container />`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class MonthsHost {}

type StoredRow = Omit<Transaction, "myShare" | "items"> & {
	items: Omit<TransactionItem, "myShare">[];
};

interface StoredMonth {
	period: Period;
	sections: Section[];
	rows: StoredRow[];
}

const BASE = "/v1";

function key({ year, month }: MonthRef) {
	return `${year}-${month}`;
}

function section(
	id: string,
	name: string,
	type: Section["type"],
	extra: Partial<Section> = {}
): Section {
	return {
		id,
		code: name.toLowerCase(),
		name,
		description: null,
		type,
		sortOrder: 0,
		countsInTotal: true,
		recurringByDefault: false,
		shareType: "percent",
		shareValue: 100,
		defaultContactId: null,
		...extra
	};
}

function row(
	id: string,
	sectionId: string,
	description: string,
	amount: number,
	extra: Partial<StoredRow> = {}
): StoredRow {
	return {
		id,
		sectionId,
		description,
		amount,
		shareType: null,
		shareValue: null,
		paid: false,
		paidAt: null,
		sortOrder: 0,
		notes: null,
		series: null,
		installment: null,
		contactId: null,
		splitContactId: null,
		debtor: null,
		items: [],
		...extra
	};
}

function roundAwayFromZero(value: number) {
	return Math.sign(value) * Math.round(Math.abs(value));
}

function roundOneDecimal(value: number) {
	return (Math.sign(value) * Math.round(Math.abs(value) * 10)) / 10;
}

function shareOf(amount: number, type: ShareType, value: number) {
	if (type === "fixed") {
		return Math.sign(amount) * Math.min(Math.abs(value), Math.abs(amount));
	}
	return roundAwayFromZero((amount * value) / 100);
}

function served(stored: StoredRow, sections: Section[]): Transaction {
	const owner = sections.find(
		candidate => candidate.id === stored.sectionId
	)!;
	const items = stored.items.map(item => ({
		...item,
		myShare:
			item.shareType && item.shareValue !== null
				? shareOf(item.amount, item.shareType, item.shareValue)
				: item.amount
	}));
	const myShare = items.length
		? items.reduce((sum, item) => sum + item.myShare, 0)
		: shareOf(
				stored.amount,
				stored.shareType ?? owner.shareType,
				stored.shareValue ?? owner.shareValue
			);
	return { ...stored, items, myShare };
}

function summarize(month: StoredMonth): MonthSummary {
	const rows = month.rows.map(stored => served(stored, month.sections));
	const bySection = month.sections.map(owner => {
		const own = rows.filter(candidate => candidate.sectionId === owner.id);
		return {
			id: owner.id,
			code: owner.code,
			name: owner.name,
			type: owner.type,
			countsInTotal: owner.countsInTotal,
			total: own.reduce((sum, candidate) => sum + candidate.amount, 0),
			myShare: own.reduce((sum, candidate) => sum + candidate.myShare, 0),
			rowCount: own.length,
			paidCount: own.filter(candidate => candidate.paid).length,
			percentOfIncome: null as number | null
		};
	});
	const sumOf = (type: Section["type"]) =>
		bySection
			.filter(owner => owner.type === type && owner.countsInTotal)
			.reduce((sum, owner) => sum + owner.myShare, 0);
	const income = sumOf("income");
	const expenses = sumOf("expense");
	const balance = income - expenses;
	const percent = (value: number) =>
		income > 0 ? roundOneDecimal((value * 100) / income) : null;
	const pendingExpenses = rows
		.filter(candidate => {
			const owner = month.sections.find(
				item => item.id === candidate.sectionId
			)!;
			return (
				!candidate.paid &&
				owner.type === "expense" &&
				owner.countsInTotal
			);
		})
		.reduce((sum, candidate) => sum + candidate.myShare, 0);
	return {
		sections: bySection.map(owner => ({
			...owner,
			percentOfIncome: percent(owner.myShare)
		})),
		income,
		expenses,
		balance,
		pendingExpenses,
		balancePercentOfIncome: percent(balance)
	};
}

describe("Months interaction", () => {
	let httpTesting: HttpTestingController;
	let months: Map<string, StoredMonth>;
	let codes: { code: string; name: string }[];
	let contacts: Contact[];
	let nextId: number;
	let paidBodies: unknown[];
	let createdRows: { body: unknown; scope: string | null }[];
	let updatedRows: { body: unknown; scope: string | null }[];
	let createdItems: unknown[];
	let createdSections: unknown[];
	let deletedSections: string[];
	let createdPeriods: unknown[];

	function newId(prefix: string) {
		nextId++;
		return `${prefix}-${nextId}`;
	}

	function failure(
		req: TestRequest,
		status: number,
		code: string,
		message: string
	) {
		req.flush(
			{ statusCode: status, code, message },
			{ status, statusText: code }
		);
	}

	function sortedPeriods() {
		return [...months.values()]
			.map(month => month.period)
			.sort((a, b) => a.year - b.year || a.month - b.month);
	}

	function answer(req: TestRequest) {
		const { method, url, body } = req.request;
		const scope = req.request.params.get("scope");
		if (method === "GET" && url === `${BASE}/periods`) {
			return req.flush(sortedPeriods());
		}
		if (method === "POST" && url === `${BASE}/periods`) {
			createdPeriods.push(body);
			const ref = body as MonthRef;
			const previous = sortedPeriods()
				.filter(
					period =>
						period.year < ref.year ||
						(period.year === ref.year && period.month < ref.month)
				)
				.at(-1);
			const source = previous ? months.get(key(previous)) : undefined;
			const created: StoredMonth = {
				period: { id: newId("p"), ...ref },
				sections: (source?.sections ?? []).map(owner => ({
					...owner,
					id: newId("s")
				})),
				rows: []
			};
			months.set(key(ref), created);
			return req.flush(created.period, {
				status: 201,
				statusText: "Created"
			});
		}
		if (method === "GET" && url === `${BASE}/sections/codes`) {
			return req.flush(codes);
		}
		if (method === "GET" && url === `${BASE}/contacts`) {
			return req.flush(contacts);
		}
		const match = url.match(
			/^\/v1\/periods\/(\d+)\/(\d+)(?:\/(summary|sections|transactions))?(?:\/([^/]+))?(?:\/items)?(?:\/([^/]+))?$/
		);
		if (!match) {
			throw new Error(`Unexpected request: ${method} ${url}`);
		}
		const [, year, monthNumber, resource, id, itemId] = match;
		const month = months.get(`${Number(year)}-${Number(monthNumber)}`);
		if (!month) {
			return failure(
				req,
				404,
				"PERIOD_NOT_FOUND",
				"The month does not exist"
			);
		}
		if (resource === "summary") {
			return req.flush(summarize(month));
		}
		if (resource === "sections") {
			return answerSections(req, month, id);
		}
		if (resource === "transactions") {
			if (url.includes("/items")) {
				return answerItems(req, month, id, itemId);
			}
			return answerTransactions(req, month, id, scope);
		}
		throw new Error(`Unexpected request: ${method} ${url}`);
	}

	function answerSections(req: TestRequest, month: StoredMonth, id?: string) {
		const { method, body } = req.request;
		if (method === "GET") {
			return req.flush(month.sections);
		}
		if (method === "POST") {
			createdSections.push(body);
			const created = section(newId("s"), body.name, body.type, {
				...body,
				code: body.code ?? body.name.toLowerCase()
			});
			delete (created as Partial<{ connect: boolean }>).connect;
			month.sections.push(created);
			return req.flush(created, { status: 201, statusText: "Created" });
		}
		const target = month.sections.find(candidate => candidate.id === id);
		if (!target) {
			return failure(
				req,
				404,
				"SECTION_NOT_FOUND",
				"The section does not exist"
			);
		}
		if (method === "PATCH") {
			Object.assign(target, body);
			return req.flush(target);
		}
		if (method === "DELETE") {
			if (month.rows.some(candidate => candidate.sectionId === id)) {
				return failure(
					req,
					409,
					"SECTION_NOT_EMPTY",
					"The section has rows"
				);
			}
			deletedSections.push(target.name);
			month.sections = month.sections.filter(
				candidate => candidate.id !== id
			);
			return req.flush(null, { status: 204, statusText: "No Content" });
		}
		throw new Error(`Unexpected section request: ${method}`);
	}

	function propagationFor(month: StoredMonth, stored: StoredRow) {
		const owner = month.sections.find(
			item => item.id === stored.sectionId
		)!;
		const later = sortedPeriods().filter(
			period =>
				period.year > month.period.year ||
				(period.year === month.period.year &&
					period.month > month.period.month)
		);
		const hasSection = (period: Period) =>
			months
				.get(key(period))!
				.sections.some(candidate => candidate.code === owner.code);
		const strip = ({ year, month: number }: Period) => ({
			year,
			month: number
		});
		return {
			applied: later.filter(hasSection).map(strip),
			skipped: later.filter(period => !hasSection(period)).map(strip)
		};
	}

	function answerTransactions(
		req: TestRequest,
		month: StoredMonth,
		id: string | undefined,
		scope: string | null
	) {
		const { method, body } = req.request;
		if (method === "GET") {
			return req.flush(
				month.rows.map(stored => served(stored, month.sections))
			);
		}
		if (method === "POST") {
			createdRows.push({ body, scope });
			const owner = month.sections.find(
				candidate => candidate.id === body.sectionId
			)!;
			const recurring = body.recurring ?? owner.recurringByDefault;
			const created = row(
				newId("t"),
				body.sectionId,
				body.description,
				body.amount,
				{
					shareType: body.shareType ?? null,
					shareValue: body.shareValue ?? null,
					notes: body.notes ?? null,
					series: body.installment
						? {
								id: newId("series"),
								kind: "installment",
								endedAt: null
							}
						: recurring
							? {
									id: newId("series"),
									kind: "recurring",
									endedAt: null
								}
							: null,
					installment: body.installment ?? null,
					contactId: body.contactId ?? null,
					splitContactId: body.splitContactId ?? null,
					debtor: body.debtor ?? null
				}
			);
			month.rows.push(created);
			return req.flush(
				{ ...served(created, month.sections), propagation: null },
				{ status: 201, statusText: "Created" }
			);
		}
		const target = month.rows.find(candidate => candidate.id === id);
		if (!target) {
			return failure(req, 404, "TRANSACTION_NOT_FOUND", "Not found");
		}
		if (method === "PATCH") {
			if ("paid" in body && Object.keys(body).length === 1) {
				paidBodies.push(body);
			} else {
				updatedRows.push({ body, scope });
			}
			Object.assign(target, body);
			const propagation =
				scope === "following" && target.series
					? propagationFor(month, target)
					: null;
			return req.flush({
				...served(target, month.sections),
				propagation
			});
		}
		if (method === "DELETE") {
			month.rows = month.rows.filter(candidate => candidate.id !== id);
			return req.flush(null, { status: 204, statusText: "No Content" });
		}
		throw new Error(`Unexpected transaction request: ${method}`);
	}

	function answerItems(
		req: TestRequest,
		month: StoredMonth,
		id: string | undefined,
		itemId: string | undefined
	) {
		const { method, body } = req.request;
		const target = month.rows.find(candidate => candidate.id === id);
		if (!target) {
			return failure(req, 404, "TRANSACTION_NOT_FOUND", "Not found");
		}
		if (method === "POST") {
			createdItems.push(body);
			target.items.push({
				id: newId("i"),
				description: body.description,
				amount: body.amount,
				date: body.date,
				shareType: body.shareType ?? null,
				shareValue: body.shareValue ?? null
			});
		} else if (method === "DELETE") {
			target.items = target.items.filter(item => item.id !== itemId);
		} else {
			throw new Error(`Unexpected item request: ${method}`);
		}
		target.amount = target.items.length
			? target.items.reduce((sum, item) => sum + item.amount, 0)
			: target.amount;
		if (method === "DELETE") {
			return req.flush(null, { status: 204, statusText: "No Content" });
		}
		return req.flush(served(target, month.sections), {
			status: 201,
			statusText: "Created"
		});
	}

	function answerPending() {
		for (let round = 0; round < 10; round++) {
			const pending = httpTesting
				.match(() => true)
				.filter(req => !req.cancelled);
			if (pending.length === 0) {
				return;
			}
			pending.forEach(answer);
		}
	}

	async function untilVisible(assertion: () => void) {
		await waitFor(() => {
			answerPending();
			assertion();
		});
	}

	async function renderMonths(initialRoute = "/months/2026/12") {
		const { fixture } = await render(MonthsHost, {
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideAppLocale()
			],
			routes: [
				{
					path: "months/:year/:month",
					canMatch: [isMonthPath],
					title: monthTitle,
					component: MonthPage
				}
			],
			initialRoute
		});
		TestBed.inject(ApplicationRef).components.push(fixture.componentRef);
		httpTesting = TestBed.inject(HttpTestingController);
		return fixture;
	}

	async function renderDecember() {
		const fixture = await renderMonths();
		await untilVisible(() =>
			expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
				"$2.033.490"
			)
		);
		return fixture;
	}

	function card(name: string) {
		return within(
			screen.getByRole("article", { name: new RegExp(`^${name}`) })
		);
	}

	function dialog(name: string | RegExp) {
		return within(screen.getByRole("dialog", { name }));
	}

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 8, 10, 0));
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({
				matches: false,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		);
		contacts = [
			contactFixture(),
			contactFixture({ id: "c-juan", name: "Juan" })
		];
		nextId = 0;
		paidBodies = [];
		createdRows = [];
		updatedRows = [];
		createdItems = [];
		createdSections = [];
		deletedSections = [];
		createdPeriods = [];
		codes = [
			{ code: "trabajo", name: "Trabajo" },
			{ code: "hogar", name: "Hogar" },
			{ code: "personales", name: "Personales" },
			{ code: "mascotas", name: "Mascotas" }
		];
		const december: StoredMonth = {
			period: { id: "p-dec", year: 2026, month: 12 },
			sections: [
				section("s-work", "Trabajo", "income", {
					recurringByDefault: true
				}),
				section("s-home", "Hogar", "expense", {
					sortOrder: 1,
					shareValue: 50,
					recurringByDefault: true
				}),
				section("s-personal", "Personales", "expense", { sortOrder: 2 })
			],
			rows: [
				row("t-salary", "s-work", "Sueldo", 2450000, {
					paid: true,
					series: {
						id: "series-salary",
						kind: "recurring",
						endedAt: null
					}
				}),
				row("t-rent", "s-home", "Arriendo", 650000, {
					paid: true,
					series: {
						id: "series-rent",
						kind: "recurring",
						endedAt: null
					}
				}),
				row("t-internet", "s-home", "Internet", 24990, {
					series: {
						id: "series-internet",
						kind: "recurring",
						endedAt: null
					}
				}),
				row("t-groceries", "s-home", "Supermercado", 98050),
				row("t-gym", "s-personal", "Gimnasio", 29990)
			]
		};
		months = new Map([
			[
				"2026-11",
				{
					period: { id: "p-nov", year: 2026, month: 11 },
					sections: [],
					rows: []
				}
			],
			["2026-12", december],
			[
				"2027-1",
				{
					period: { id: "p-jan", year: 2027, month: 1 },
					sections: [section("s-work-jan", "Trabajo", "income")],
					rows: []
				}
			]
		]);
	});

	afterEach(() => {
		answerPending();
		httpTesting.verify();
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it("loads a month with its balance, where the income goes and both columns", async () => {
		await renderDecember();

		expect(screen.getByText(/contando solo mi parte/)).toHaveTextContent(
			"Entran +$2.450.000 y salen −$416.510, contando solo mi parte."
		);
		expect(
			screen.getByRole("img", { name: /^Adónde va lo que entra/ })
		).toHaveAccessibleName(
			"Adónde va lo que entra: Hogar 15,8%, Personales 1,2%, libre 83%."
		);
		expect(screen.getByText("Por pagar $91.510")).toBeInTheDocument();

		const strip = within(screen.getByRole("navigation", { name: "Meses" }));
		expect(
			strip.getByRole("link", { name: "Diciembre 2026" })
		).toHaveAttribute("aria-current", "page");
		expect(
			strip.getByRole("link", { name: "Enero 2027, proyección" })
		).toHaveAttribute("href", "/months/2027/1");
		expect(
			strip.getByRole("button", { name: "Crear febrero 2027" })
		).toBeInTheDocument();

		const home = card("Hogar");
		expect(
			home.getByRole("img", { name: "1 de 3 filas pagadas" })
		).toBeInTheDocument();
		expect(home.getByText("Mi parte 50%")).toBeInTheDocument();
		expect(home.getByText("$386.520")).toBeInTheDocument();
		expect(home.getByText("de $773.040")).toBeInTheDocument();
		expect(home.getByText("mía $325.000")).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { level: 2, name: "Ingresos" })
		).toBeInTheDocument();
		expect(
			screen.getByText("+$2.450.000", { selector: "span" })
		).toBeInTheDocument();
	});

	it("marks a row as paid once and reloads the summary", async () => {
		const user = userEvent.setup();
		await renderDecember();

		const internet = screen.getByRole("checkbox", {
			name: "Pagado: Internet"
		});
		await user.click(internet);
		await waitFor(() => {
			expect(internet).toHaveAttribute("aria-checked", "true");
			expect(internet).toHaveAttribute("aria-busy", "true");
		});
		await user.click(internet);

		await untilVisible(() =>
			expect(
				card("Hogar").getByRole("img", { name: "2 de 3 filas pagadas" })
			).toBeInTheDocument()
		);
		expect(paidBodies).toEqual([{ paid: true }]);
		expect(
			screen.getByRole("checkbox", { name: "Pagado: Internet" })
		).toHaveAttribute("aria-checked", "true");
		expect(screen.getByText("Por pagar $79.015")).toBeInTheDocument();
	});

	it("creates a row in a section with the repetition the section suggests", async () => {
		const user = userEvent.setup();
		await renderDecember();

		await user.click(
			card("Personales").getByRole("button", {
				name: "Agregar en Personales"
			})
		);
		const editor = dialog("Nueva fila");
		expect(
			editor.getByRole("radio", { name: "Personales" })
		).toHaveAttribute("aria-checked", "true");
		expect(editor.getByRole("radio", { name: "Una vez" })).toHaveAttribute(
			"aria-checked",
			"true"
		);

		await user.click(editor.getByRole("button", { name: "Agregar" }));
		expect(editor.getByText("Escribe el monto.")).toBeInTheDocument();
		expect(editor.getByLabelText("Monto")).toHaveFocus();

		await user.type(editor.getByLabelText("Monto"), "15.000");
		await user.type(editor.getByLabelText("Descripción"), "Peluquería");
		await user.click(editor.getByRole("radio", { name: "Hogar" }));
		expect(
			editor.getByRole("radio", { name: "Repetir cada mes" })
		).toHaveAttribute("aria-checked", "true");
		await user.click(editor.getByRole("radio", { name: "Personales" }));
		await user.click(editor.getByRole("button", { name: "Agregar" }));

		await untilVisible(() =>
			expect(
				card("Personales").getByRole("button", {
					name: /^Editar Peluquería, \$15\.000(,|$)/
				})
			).toBeInTheDocument()
		);
		expect(createdRows).toEqual([
			{
				body: {
					sectionId: "s-personal",
					description: "Peluquería",
					amount: 15000,
					recurring: false
				},
				scope: "this"
			}
		]);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("edits a row of a series for this and the following months and warns about the skipped ones", async () => {
		const user = userEvent.setup();
		await renderDecember();

		await user.click(
			screen.getByRole("button", {
				name: /^Editar Arriendo, \$650\.000(,|$)/
			})
		);
		const editor = dialog("Editar fila");
		expect(
			editor.getByText(/Esta fila se repite cada mes/)
		).toBeInTheDocument();
		const amount = editor.getByLabelText("Monto");
		await user.clear(amount);
		await user.type(amount, "700000");
		await user.click(
			editor.getByRole("radio", { name: "Este y los siguientes" })
		);
		await user.click(
			editor.getByRole("button", { name: "Guardar cambios" })
		);

		await untilVisible(() =>
			expect(
				screen.getByRole("button", {
					name: /^Editar Arriendo, \$700\.000(,|$)/
				})
			).toBeInTheDocument()
		);
		expect(updatedRows).toEqual([
			{ body: { amount: 700000 }, scope: "following" }
		]);
		expect(
			await screen.findByText(
				"No se aplicó en enero 2027: ese mes no tiene la sección."
			)
		).toBeInTheDocument();
	});

	it("sends the rest of a section to a contact and changes it in one row", async () => {
		const user = userEvent.setup();
		await renderDecember();

		await user.click(
			screen.getByRole("button", { name: "Acciones de Hogar" })
		);
		await user.click(
			await screen.findByRole("menuitem", { name: "Editar sección" })
		);
		const sectionEditor = dialog("Editar Hogar");
		await untilVisible(() =>
			expect(
				sectionEditor.getByRole("radio", { name: "Prici" })
			).toBeInTheDocument()
		);
		await user.click(sectionEditor.getByRole("radio", { name: "Prici" }));
		await user.click(
			sectionEditor.getByRole("button", { name: "Guardar cambios" })
		);
		await untilVisible(() =>
			expect(card("Hogar").getByText("Resto a Prici")).toBeInTheDocument()
		);

		await user.click(
			screen.getByRole("button", { name: /^Editar Internet/ })
		);
		const rowEditor = dialog("Editar fila");
		await untilVisible(() =>
			expect(
				rowEditor.getByRole("radio", { name: "Prici, como la sección" })
			).toHaveAttribute("aria-checked", "true")
		);
		await user.click(
			within(
				rowEditor.getByRole("radiogroup", {
					name: "Contacto al que va el resto"
				})
			).getByRole("radio", { name: "Juan" })
		);
		await user.click(
			rowEditor.getByRole("button", { name: "Guardar cambios" })
		);

		await untilVisible(() =>
			expect(card("Hogar").getByText("Resto a Juan")).toBeInTheDocument()
		);
		expect(updatedRows).toEqual([
			{ body: { splitContactId: "c-juan" }, scope: "this" }
		]);
	});

	it("adds a dated item to a row and makes its amount the sum of the items", async () => {
		const user = userEvent.setup();
		await renderDecember();

		await user.click(
			screen.getByRole("button", {
				name: /^Editar Supermercado, \$98\.050(,|$)/
			})
		);
		const editor = dialog("Editar fila");
		await user.click(editor.getByRole("button", { name: "Agregar ítem" }));
		await user.type(editor.getByLabelText("Descripción del ítem"), "Jumbo");
		await user.type(editor.getByLabelText("Monto del ítem"), "45990");
		await pickCalendarDate(
			user,
			editor.getByRole("button", { name: /^Fecha del ítem:/ }),
			"2026-11-28"
		);
		await user.click(editor.getByRole("button", { name: "Agregar ítem" }));

		await untilVisible(() =>
			expect(
				editor.getByRole("button", { name: "Editar ítem Jumbo" })
			).toBeInTheDocument()
		);
		expect(createdItems).toEqual([
			{
				description: "Jumbo",
				amount: 45990,
				date: "2026-11-28",
				shareType: null,
				shareValue: null
			}
		]);
		expect(editor.getByLabelText("Monto")).toHaveAttribute("readonly");
		expect(editor.getByLabelText("Monto")).toHaveValue("$45.990");
		expect(editor.getByText("Es la suma de su ítem.")).toBeInTheDocument();
		expect(editor.getByText("28 nov")).toBeInTheDocument();

		await user.click(editor.getByRole("button", { name: "Cancelar" }));
		await untilVisible(() =>
			expect(
				screen.getByRole("button", {
					name: /^Editar Supermercado, \$45\.990(,|$)/
				})
			).toBeInTheDocument()
		);
		expect(card("Hogar").getByText("1 ítem")).toBeInTheDocument();
	});

	it("creates a section, connecting it with the one of earlier months, and deletes it", async () => {
		const user = userEvent.setup();
		await renderDecember();

		await user.click(screen.getByRole("button", { name: "Nueva sección" }));
		answerPending();
		const editor = dialog("Nueva sección");
		await user.type(editor.getByLabelText("Nombre"), "mascotas");
		expect(
			editor.getByText(/Ya usaste “Mascotas” en otros meses/)
		).toBeInTheDocument();
		expect(
			editor.getByRole("radio", { name: "Conectar con Mascotas" })
		).toHaveAttribute("aria-checked", "true");
		await user.click(editor.getByRole("button", { name: "Crear sección" }));

		await untilVisible(() =>
			expect(
				screen.getByRole("article", { name: /^mascotas/ })
			).toBeInTheDocument()
		);
		expect(createdSections).toEqual([
			{
				name: "mascotas",
				type: "expense",
				shareType: "percent",
				shareValue: 100,
				countsInTotal: true,
				recurringByDefault: false,
				sortOrder: 3,
				code: "mascotas"
			}
		]);

		await user.click(
			screen.getByRole("button", { name: "Acciones de mascotas" })
		);
		await user.click(
			await screen.findByRole("menuitem", { name: "Eliminar sección" })
		);
		const confirm = dialog("Eliminar mascotas");
		await user.click(
			confirm.getByRole("button", { name: "Eliminar sección" })
		);

		await untilVisible(() =>
			expect(
				screen.queryByRole("article", { name: /^mascotas/ })
			).not.toBeInTheDocument()
		);
		expect(deletedSections).toEqual(["mascotas"]);
	});

	it("explains that a section with rows has to be emptied before deleting it", async () => {
		const user = userEvent.setup();
		await renderDecember();

		await user.click(
			screen.getByRole("button", { name: "Acciones de Personales" })
		);
		await user.click(
			await screen.findByRole("menuitem", { name: "Eliminar sección" })
		);

		const confirm = dialog("Eliminar Personales");
		expect(
			confirm.getByText(/Hay que vaciarla primero/)
		).toBeInTheDocument();
		expect(
			confirm.queryByRole("button", { name: "Eliminar sección" })
		).not.toBeInTheDocument();
		await user.click(confirm.getByRole("button", { name: "Entendido" }));
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		);
	});

	it("creates a month that does not exist yet and shows it", async () => {
		const user = userEvent.setup();
		await renderMonths("/months/2027/2");

		await untilVisible(() =>
			expect(
				screen.getByRole("heading", {
					name: "Febrero 2027 todavía no existe"
				})
			).toBeInTheDocument()
		);
		expect(document.title).toBe("Febrero 2027 · Arqueo");
		await user.click(
			within(
				screen.getByRole("region", {
					name: "Febrero 2027 todavía no existe"
				})
			).getByRole("button", { name: "Crear febrero 2027" })
		);

		await untilVisible(() =>
			expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
				"Febrero 2027 · balance"
			)
		);
		expect(createdPeriods).toEqual([{ year: 2027, month: 2 }]);
		expect(
			within(screen.getByRole("navigation", { name: "Meses" })).getByRole(
				"link",
				{ name: "Febrero 2027, proyección" }
			)
		).toHaveAttribute("aria-current", "page");
		expect(
			screen.getByText(/No hay ingresos que sumen al total/)
		).toBeInTheDocument();
	});

	it("creates the month after the last one from the strip and goes to it", async () => {
		const user = userEvent.setup();
		await renderDecember();

		await user.click(
			screen.getByRole("button", { name: "Crear febrero 2027" })
		);

		await untilVisible(() =>
			expect(TestBed.inject(Router).url).toBe("/months/2027/2")
		);
		expect(createdPeriods).toEqual([{ year: 2027, month: 2 }]);
	});
});
