import "@testing-library/jest-dom/vitest";

import { ApplicationRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { ToastService } from "../../../core/services/toast";
import { UiToastContainer } from "./ui-toast-container";

describe("UiToastContainer", () => {
	describe("registration", () => {
		const toasts = {
			registerTemplate: vi.fn(),
			unregisterTemplate: vi.fn()
		};

		beforeEach(() => {
			toasts.registerTemplate.mockReset();
			toasts.unregisterTemplate.mockReset();
			TestBed.configureTestingModule({
				providers: [{ provide: ToastService, useValue: toasts }]
			});
		});

		it("registers its template on start and unregisters the same one when it goes away", () => {
			const fixture = TestBed.createComponent(UiToastContainer);
			fixture.detectChanges();

			expect(toasts.registerTemplate).toHaveBeenCalledOnce();
			const registered = toasts.registerTemplate.mock.calls[0][0];

			fixture.destroy();

			expect(toasts.unregisterTemplate).toHaveBeenCalledWith(registered);
		});
	});

	describe("with the real toast service", () => {
		let service: ToastService;

		function renderContainer() {
			const fixture = TestBed.createComponent(UiToastContainer);
			TestBed.inject(ApplicationRef).components.push(
				fixture.componentRef
			);
			fixture.detectChanges();
			service = TestBed.inject(ToastService);
			return fixture;
		}

		async function settle(fixture: { whenStable(): Promise<unknown> }) {
			await new Promise(resolve => setTimeout(resolve));
			TestBed.inject(ApplicationRef).tick();
			await fixture.whenStable();
		}

		function renderedToasts(text: string) {
			return [
				...document.querySelectorAll<HTMLElement>("[ngpToast]")
			].filter(toast => toast.textContent?.includes(text));
		}

		afterEach(() => {
			TestBed.resetTestingModule();
		});

		it.each([
			["info", "info", "text-brand"],
			["success", "check_circle", "text-success"],
			["warning", "warning", "text-warning"],
			["error", "error", "text-danger"]
		] as const)(
			"paints a %s toast with the %s icon and the %s tone",
			async (variant, icon, toneClass) => {
				const fixture = renderContainer();

				service[variant](`Aviso ${variant}`);
				await settle(fixture);

				const [toast] = renderedToasts(`Aviso ${variant}`);
				expect(toast).toHaveClass(toneClass);
				expect(
					toast.querySelector(".material-icons")
				).toHaveTextContent(icon);
			}
		);

		it("closes the toast with its dismiss button", async () => {
			const fixture = renderContainer();
			service.success("Guardado");
			await settle(fixture);

			renderedToasts("Guardado")[0]
				.querySelector<HTMLButtonElement>("[aria-label='Cerrar aviso']")
				?.click();
			await settle(fixture);

			expect(
				renderedToasts("Guardado").filter(
					toast => toast.dataset["visible"] !== "false"
				)
			).toHaveLength(0);
		});

		it("shows a single toast when the same message is fired repeatedly", async () => {
			const fixture = renderContainer();

			for (let attempt = 0; attempt < 5; attempt++) {
				service.warning("Demasiados intentos");
			}
			await settle(fixture);
			await settle(fixture);

			expect(
				renderedToasts("Demasiados intentos").filter(
					toast => toast.dataset["visible"] !== "false"
				)
			).toHaveLength(1);
		});
	});
});
