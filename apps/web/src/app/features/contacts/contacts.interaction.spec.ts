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
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { type Contact } from "../../core/models";
import { UiToastContainer } from "../../shared/ui";
import { ContactsPage } from "./contacts-page/contacts-page";

@Component({
	selector: "app-contacts-host",
	imports: [ContactsPage, UiToastContainer],
	template: `<app-contacts-page /><ui-toast-container />`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class ContactsHost {}

const NOW = "2026-12-08T12:00:00.000Z";
const BASE = "/v1/contacts";

function contact(id: string, name: string, deletedAt: string | null = null) {
	return { id, name, createdAt: NOW, updatedAt: NOW, deletedAt };
}

describe("Contacts interaction", () => {
	let httpTesting: HttpTestingController;
	let contacts: Contact[];
	let sent: { method: string; url: string; body: unknown }[];
	let listStatus: number;

	function notFound(req: TestRequest) {
		req.flush(
			{
				statusCode: 404,
				code: "CONTACT_NOT_FOUND",
				message: "The contact does not exist"
			},
			{ status: 404, statusText: "Not Found" }
		);
	}

	function answer(req: TestRequest) {
		const { method, url, body } = req.request;
		if (method === "GET" && url === BASE) {
			expect(req.request.params.get("scope")).toBe("all");
			if (listStatus !== 200) {
				return req.flush(null, {
					status: listStatus,
					statusText: "Error"
				});
			}
			return req.flush(contacts.map(item => ({ ...item })));
		}
		sent.push({ method, url, body });
		if (method === "POST" && url === BASE) {
			const created = contact("c-new", body.name);
			contacts.push(created);
			return req.flush(created, { status: 201, statusText: "Created" });
		}
		const [id, action] = url.slice(BASE.length + 1).split("/");
		const target = contacts.find(item => item.id === id);
		if (method !== "PATCH") {
			throw new Error(`Unexpected request: ${method} ${url}`);
		}
		if (!target) {
			return notFound(req);
		}
		if (!action) {
			Object.assign(target, body);
			return req.flush(target);
		}
		target.deletedAt = action === "deactivate" ? NOW : null;
		return req.flush(null, { status: 204, statusText: "No Content" });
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

	async function renderContacts() {
		const { fixture } = await render(ContactsHost, {
			providers: [provideHttpClient(), provideHttpClientTesting()]
		});
		TestBed.inject(ApplicationRef).components.push(fixture.componentRef);
		httpTesting = TestBed.inject(HttpTestingController);
	}

	function names() {
		return within(screen.getByRole("list", { name: "Contactos" }))
			.getAllByRole("listitem")
			.map(item => item.querySelector(".truncate")?.textContent?.trim());
	}

	beforeEach(() => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({
				matches: false,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		);
		listStatus = 200;
		sent = [];
		contacts = [
			contact("c-juan", "Juan"),
			contact("c-pedro", "Pedro", NOW),
			contact("c-prici", "Prici")
		];
	});

	afterEach(() => {
		answerPending();
		httpTesting.verify();
		vi.unstubAllGlobals();
	});

	it("lists the active contacts and keeps the deactivated ones a click away", async () => {
		const user = userEvent.setup();
		await renderContacts();
		expect(screen.getByRole("status")).toHaveTextContent(
			"Cargando los contactos"
		);

		await untilVisible(() => expect(names()).toEqual(["Juan", "Prici"]));
		await user.click(screen.getByRole("radio", { name: /Desactivados/ }));

		expect(names()).toEqual(["Pedro"]);
		expect(
			screen.queryByRole("button", { name: "Renombrar Pedro" })
		).not.toBeInTheDocument();
	});

	it("creates the first contact from the empty state after validating its name", async () => {
		const user = userEvent.setup();
		contacts = [];
		await renderContacts();
		await untilVisible(() =>
			expect(
				screen.getByRole("heading", {
					name: "Todavía no tienes contactos"
				})
			).toBeInTheDocument()
		);

		await user.click(
			screen.getByRole("button", { name: "Nuevo contacto" })
		);
		const editor = within(
			await screen.findByRole("dialog", { name: "Nuevo contacto" })
		);
		const submit = editor.getByRole("button", { name: "Crear contacto" });
		await user.click(submit);
		expect(
			editor.getByText("Escribe el nombre del contacto.")
		).toBeInTheDocument();
		await user.type(editor.getByLabelText("Nombre"), "---");
		expect(
			editor.getByText("Usa al menos una letra o un número.")
		).toBeInTheDocument();
		await user.clear(editor.getByLabelText("Nombre"));
		await user.type(editor.getByLabelText("Nombre"), "a".repeat(81));
		expect(
			editor.getByText("Usa como máximo 80 caracteres.")
		).toBeInTheDocument();
		await user.clear(editor.getByLabelText("Nombre"));
		await user.type(editor.getByLabelText("Nombre"), "  Prici {Enter}");

		await untilVisible(() => expect(names()).toEqual(["Prici"]));
		expect(sent).toEqual([
			{ method: "POST", url: BASE, body: { name: "Prici" } }
		]);
	});

	it("renames a contact and sends nothing when the name did not change", async () => {
		const user = userEvent.setup();
		await renderContacts();
		await untilVisible(() => expect(names()).toContain("Prici"));

		await user.click(
			screen.getByRole("button", { name: "Renombrar Prici" })
		);
		await user.click(
			await screen.findByRole("button", { name: "Guardar cambios" })
		);
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		);
		expect(sent).toEqual([]);

		await user.click(
			screen.getByRole("button", { name: "Renombrar Prici" })
		);
		const name = await screen.findByLabelText("Nombre");
		await user.clear(name);
		await user.type(name, "Priscila{Enter}");

		await untilVisible(() => expect(names()).toEqual(["Juan", "Priscila"]));
		expect(sent).toEqual([
			{
				method: "PATCH",
				url: `${BASE}/c-prici`,
				body: { name: "Priscila" }
			}
		]);
	});

	it("deactivates a contact once and reactivates it", async () => {
		const user = userEvent.setup();
		await renderContacts();
		await untilVisible(() => expect(names()).toContain("Prici"));

		await user.dblClick(
			screen.getByRole("button", { name: "Desactivar Prici" })
		);
		await untilVisible(() => expect(names()).toEqual(["Juan"]));
		expect(sent).toEqual([
			{ method: "PATCH", url: `${BASE}/c-prici/deactivate`, body: null }
		]);
		expect(
			await screen.findByText(/Desactivaste a Prici/)
		).toBeInTheDocument();

		await user.click(screen.getByRole("radio", { name: /Desactivados/ }));
		await user.click(
			screen.getByRole("button", { name: "Reactivar Prici" })
		);
		await untilVisible(() => expect(names()).toEqual(["Pedro"]));
		expect(sent.at(-1)).toEqual({
			method: "PATCH",
			url: `${BASE}/c-prici/reactivate`,
			body: null
		});
	});

	it("reloads the list when a contact no longer exists", async () => {
		const user = userEvent.setup();
		await renderContacts();
		await untilVisible(() => expect(names()).toContain("Prici"));

		contacts = contacts.filter(item => item.id !== "c-prici");
		await user.click(
			screen.getByRole("button", { name: "Desactivar Prici" })
		);

		await untilVisible(() => expect(names()).toEqual(["Juan"]));
		expect(
			await screen.findByText("El contacto no existe o está desactivado.")
		).toBeInTheDocument();
	});

	it("offers a retry when the contacts fail to load", async () => {
		const user = userEvent.setup();
		listStatus = 500;
		await renderContacts();
		await untilVisible(() =>
			expect(
				screen.getByRole("heading", {
					name: "No pudimos cargar tus contactos"
				})
			).toBeInTheDocument()
		);

		listStatus = 200;
		await user.click(screen.getByRole("button", { name: "Reintentar" }));

		await untilVisible(() => expect(names()).toEqual(["Juan", "Prici"]));
	});
});
