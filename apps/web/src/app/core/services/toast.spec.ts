import { type TemplateRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { TOAST_CONFIG, TOAST_LIBRARY_LOADER, ToastService } from "./toast";
import { type Toast } from "./toast.model";

const IDLE_PRELOAD_MS = 2000;

describe("ToastService", () => {
	const template = {} as TemplateRef<unknown>;
	let toasts: ToastService;
	let refs: { dismiss: ReturnType<typeof vi.fn> }[];
	const manager = { show: vi.fn() };
	const configs: unknown[] = [];
	let loadLibrary: ReturnType<typeof vi.fn>;

	function lastContext() {
		return manager.show.mock.lastCall?.[1].context as Toast;
	}

	function fakeLibrary() {
		return {
			NgpToastManager: class {
				show = manager.show;
			},
			provideToastConfig: (config: unknown) => {
				configs.push(config);
				return [];
			}
		};
	}

	beforeEach(async () => {
		vi.useFakeTimers();
		vi.stubGlobal("requestIdleCallback", undefined);
		refs = [];
		configs.length = 0;
		manager.show.mockReset().mockImplementation(() => {
			const ref = { dismiss: vi.fn() };
			refs.push(ref);
			return ref;
		});
		loadLibrary = vi.fn(() => Promise.resolve(fakeLibrary()));
		TestBed.configureTestingModule({
			providers: [
				{ provide: TOAST_LIBRARY_LOADER, useValue: loadLibrary }
			]
		});
		toasts = TestBed.inject(ToastService);
		await vi.advanceTimersByTimeAsync(IDLE_PRELOAD_MS);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("preloads the toast library once the browser is idle, with the shared config", () => {
		expect(loadLibrary).toHaveBeenCalledTimes(1);
		expect(configs).toEqual([
			expect.objectContaining({
				placement: TOAST_CONFIG.placement,
				offsetBottom: TOAST_CONFIG.offsetBottom,
				offsetRight: TOAST_CONFIG.offsetRight,
				gap: TOAST_CONFIG.gap,
				maxToasts: TOAST_CONFIG.maxToasts,
				ariaLive: "polite"
			})
		]);
	});

	it("does nothing while no container registered its template", () => {
		toasts.warning("Hola");

		expect(manager.show).not.toHaveBeenCalled();
	});

	it.each(["info", "success", "warning", "error"] as const)(
		"shows a %s toast with the default duration",
		variant => {
			toasts.registerTemplate(template);

			toasts[variant]("Guardado");

			expect(manager.show).toHaveBeenCalledWith(
				template,
				expect.objectContaining({ duration: TOAST_CONFIG.durationMs })
			);
			expect(lastContext()).toMatchObject({
				message: "Guardado",
				variant
			});
		}
	);

	it("accepts a custom duration", () => {
		toasts.registerTemplate(template);

		toasts.error("Falló", 9000);

		expect(manager.show).toHaveBeenCalledWith(
			template,
			expect.objectContaining({ duration: 9000 })
		);
	});

	it("replaces a toast with the same content instead of stacking copies", () => {
		toasts.registerTemplate(template);

		toasts.warning("Demasiados intentos");
		toasts.warning("Demasiados intentos");
		toasts.info("Demasiados intentos");

		expect(manager.show).toHaveBeenCalledTimes(3);
		expect(refs[0].dismiss).toHaveBeenCalledTimes(1);
		expect(refs[1].dismiss).not.toHaveBeenCalled();
		expect(refs[2].dismiss).not.toHaveBeenCalled();
	});

	it("lets the toast dismiss itself from its context", () => {
		toasts.registerTemplate(template);
		toasts.success("Listo");

		lastContext().onDismiss?.();

		expect(refs[0].dismiss).toHaveBeenCalledTimes(1);
	});

	it("stops showing toasts once its container unregisters", () => {
		toasts.registerTemplate(template);

		toasts.unregisterTemplate(template);
		toasts.info("Hola");

		expect(manager.show).not.toHaveBeenCalled();
	});

	it("keeps a newer container registered when an old one unregisters late", () => {
		const newer = {} as TemplateRef<unknown>;
		toasts.registerTemplate(template);
		toasts.registerTemplate(newer);

		toasts.unregisterTemplate(template);
		toasts.info("Hola");

		expect(manager.show).toHaveBeenCalledWith(newer, expect.anything());
	});

	it("queues toasts fired before the library loads and shows them once it does", async () => {
		TestBed.resetTestingModule();
		let resolveLibrary: (library: unknown) => void = () => undefined;
		const slowLoader = vi.fn(
			() => new Promise(resolve => (resolveLibrary = resolve))
		);
		TestBed.configureTestingModule({
			providers: [{ provide: TOAST_LIBRARY_LOADER, useValue: slowLoader }]
		});
		const service = TestBed.inject(ToastService);
		service.registerTemplate(template);

		service.warning("En cola");
		expect(manager.show).not.toHaveBeenCalled();

		resolveLibrary(fakeLibrary());
		await vi.advanceTimersByTimeAsync(0);

		expect(manager.show).toHaveBeenCalledTimes(1);
		expect(lastContext()).toMatchObject({ message: "En cola" });
		expect(slowLoader).toHaveBeenCalledTimes(1);
	});
});
