import "@testing-library/jest-dom/vitest";

import { signal } from "@angular/core";
import { render, screen } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { type Contact } from "../../../../core/models";
import { type ContactChoices } from "../../inject-contact-choices";
import { contactFixture } from "../../testing/month-fixtures";
import { ContactPicker } from "./contact-picker";

describe("ContactPicker", () => {
	async function renderPicker(
		contacts: Contact[] | null,
		inputs: { hasFailed?: boolean; emptyLabel?: string } = {}
	) {
		const choices: ContactChoices = {
			all: signal(contacts),
			hasFailed: signal(inputs.hasFailed ?? false),
			nameOf: () => null,
			reload: vi.fn(() => true)
		};
		const valueChange = vi.fn();
		const { fixture } = await render(ContactPicker, {
			inputs: {
				label: "Contacto",
				value: "",
				emptyLabel: inputs.emptyLabel ?? "Nadie",
				choices
			}
		});
		fixture.componentInstance.value.subscribe(valueChange);
		return { choices, valueChange };
	}

	it("offers nobody and the active contacts", async () => {
		const user = userEvent.setup();
		const { valueChange } = await renderPicker([
			contactFixture(),
			contactFixture({ id: "c-old", name: "Pedro", deletedAt: "2026" })
		]);

		expect(
			screen.getAllByRole("radio").map(chip => chip.textContent?.trim())
		).toEqual(["Nadie", "Prici"]);
		await user.click(screen.getByRole("radio", { name: "Prici" }));

		expect(valueChange).toHaveBeenCalledExactlyOnceWith("c-prici");
	});

	it("explains where to create contacts when there are none", async () => {
		await renderPicker([]);

		expect(screen.getByText(/créalos en Contactos/)).toBeInTheDocument();
		expect(screen.queryByRole("radio")).not.toBeInTheDocument();
	});

	it("announces that the contacts are loading", async () => {
		await renderPicker(null);

		expect(screen.getByRole("status")).toHaveTextContent(
			"Cargando los contactos"
		);
	});

	it("offers a retry when the contacts did not load", async () => {
		const user = userEvent.setup();
		const { choices } = await renderPicker(null, { hasFailed: true });

		await user.click(screen.getByRole("button", { name: "Reintentar" }));

		expect(choices.reload).toHaveBeenCalledOnce();
	});
});
