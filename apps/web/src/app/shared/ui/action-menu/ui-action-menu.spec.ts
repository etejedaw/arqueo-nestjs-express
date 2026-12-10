import "@testing-library/jest-dom/vitest";

import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { UiActionMenu } from "./ui-action-menu";
import { type UiActionMenuItem } from "./ui-action-menu.model";

const ITEMS: UiActionMenuItem[] = [
	{ id: "edit", label: "Editar sección", icon: "edit" },
	{ id: "locked", label: "Mover", icon: "drive_file_move", disabled: true },
	{
		id: "delete",
		label: "Eliminar sección",
		icon: "delete",
		tone: "danger",
		hint: "No se puede deshacer",
		separated: true
	}
];

describe("UiActionMenu", () => {
	let mobile = false;

	beforeEach(() => {
		mobile = false;
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({
				matches: mobile,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	async function renderMenu() {
		const selected = vi.fn();
		await render(UiActionMenu, {
			inputs: {
				label: "Acciones de Hogar",
				heading: "Hogar",
				items: ITEMS
			},
			on: { selected }
		});
		return selected;
	}

	function trigger() {
		return screen.getByRole("button", { name: "Acciones de Hogar" });
	}

	it("names the icon-only trigger after its label and announces a menu", async () => {
		await renderMenu();

		expect(trigger()).toHaveAttribute("aria-haspopup", "menu");
	});

	it("emits the chosen item and closes the menu", async () => {
		const user = userEvent.setup();
		const selected = await renderMenu();

		await user.click(trigger());
		const menu = await screen.findByRole("menu", { name: "Hogar" });
		await user.click(
			within(menu).getByRole("menuitem", { name: "Editar sección" })
		);

		expect(selected).toHaveBeenCalledExactlyOnceWith("edit");
		await waitFor(() =>
			expect(screen.queryByRole("menu")).not.toBeInTheDocument()
		);
	});

	it("ignores a disabled item", async () => {
		const user = userEvent.setup();
		const selected = await renderMenu();

		await user.click(trigger());
		const menu = await screen.findByRole("menu", { name: "Hogar" });
		await user.click(within(menu).getByRole("menuitem", { name: "Mover" }));

		expect(selected).not.toHaveBeenCalled();
	});

	it("paints a danger item red and describes it with its hint", async () => {
		const user = userEvent.setup();
		await renderMenu();

		await user.click(trigger());
		const remove = within(
			await screen.findByRole("menu", { name: "Hogar" })
		).getByRole("menuitem", { name: "Eliminar sección" });

		expect(remove).toHaveClass("!text-danger");
		expect(remove).toHaveAccessibleDescription("No se puede deshacer");
	});

	it("opens a bottom sheet with the same actions on mobile", async () => {
		mobile = true;
		const user = userEvent.setup();
		const selected = await renderMenu();

		expect(trigger()).toHaveAttribute("aria-haspopup", "dialog");
		await user.click(trigger());
		const sheet = await screen.findByRole("dialog", { name: "Hogar" });
		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
		expect(
			within(sheet).getByRole("button", { name: "Mover" })
		).toBeDisabled();

		await user.click(
			within(sheet).getByRole("button", { name: "Eliminar sección" })
		);

		expect(selected).toHaveBeenCalledExactlyOnceWith("delete");
		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Hogar" })
			).not.toBeInTheDocument()
		);
	});
});
