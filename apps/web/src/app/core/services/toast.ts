import {
	createEnvironmentInjector,
	DestroyRef,
	EnvironmentInjector,
	inject,
	Injectable,
	InjectionToken,
	type TemplateRef
} from "@angular/core";
import type * as ToastLibraryModule from "ng-primitives/toast";
import type { NgpToastManager, NgpToastRef } from "ng-primitives/toast";

import { type Toast, type ToastVariant } from "./toast.model";

export const TOAST_CONFIG = {
	placement: "bottom-end",
	offsetRight: 16,
	offsetBottom: 16,
	gap: 8,
	maxToasts: 4,
	durationMs: 4000
} as const;

type ToastLibrary = typeof ToastLibraryModule;

export const TOAST_LIBRARY_LOADER = new InjectionToken<
	() => Promise<ToastLibrary>
>("TOAST_LIBRARY_LOADER", {
	providedIn: "root",
	factory: () => () => import("ng-primitives/toast")
});

const PRELOAD_FALLBACK_DELAY_MS = 2000;

function whenIdle(task: () => void) {
	if (typeof window === "undefined") {
		return;
	}
	if (typeof window.requestIdleCallback === "function") {
		window.requestIdleCallback(task);
		return;
	}
	setTimeout(task, PRELOAD_FALLBACK_DELAY_MS);
}

@Injectable({ providedIn: "root" })
export class ToastService {
	private readonly injector = inject(EnvironmentInjector);
	private readonly loadLibrary = inject(TOAST_LIBRARY_LOADER);
	private manager: NgpToastManager | null = null;
	private loading: Promise<void> | null = null;
	private readonly waiting: ((manager: NgpToastManager) => void)[] = [];
	private template: TemplateRef<void> | null = null;
	private readonly shownByContent = new Map<string, NgpToastRef>();
	private toastInjector: EnvironmentInjector | null = null;
	private destroyed = false;

	constructor() {
		inject(DestroyRef).onDestroy(() => this.teardown());
		whenIdle(() => this.load());
	}

	registerTemplate(template: TemplateRef<unknown>) {
		this.template = template as TemplateRef<void>;
	}

	unregisterTemplate(template: TemplateRef<unknown>) {
		if (this.template === template) {
			this.template = null;
		}
	}

	info(message: string, durationMs?: number) {
		this.show(message, "info", durationMs);
	}

	success(message: string, durationMs?: number) {
		this.show(message, "success", durationMs);
	}

	warning(message: string, durationMs?: number) {
		this.show(message, "warning", durationMs);
	}

	error(message: string, durationMs?: number) {
		this.show(message, "error", durationMs);
	}

	private show(
		message: string,
		variant: ToastVariant,
		durationMs: number = TOAST_CONFIG.durationMs
	) {
		if (!this.template || this.destroyed) {
			return;
		}
		const template = this.template;
		const context: Toast = { message, variant };
		const contentKey = `${variant}\u0000${message}`;
		this.whenReady(manager => {
			this.shownByContent.get(contentKey)?.dismiss();
			const ref = manager.show(template, {
				duration: durationMs,
				context
			});
			this.shownByContent.set(contentKey, ref);
			context.onDismiss = () => ref.dismiss();
		});
	}

	private teardown() {
		this.destroyed = true;
		this.waiting.length = 0;
		this.shownByContent.clear();
		this.manager = null;
		this.toastInjector?.destroy();
	}

	private whenReady(task: (manager: NgpToastManager) => void) {
		if (this.manager) {
			task(this.manager);
			return;
		}
		this.waiting.push(task);
		this.load();
	}

	private load() {
		if (this.manager || this.loading || this.destroyed) {
			return;
		}
		this.loading = this.loadLibrary()
			.then(({ NgpToastManager, provideToastConfig }) => {
				if (this.destroyed) {
					return;
				}
				const injector = createEnvironmentInjector(
					[
						provideToastConfig({
							placement: TOAST_CONFIG.placement,
							offsetBottom: TOAST_CONFIG.offsetBottom,
							offsetRight: TOAST_CONFIG.offsetRight,
							gap: TOAST_CONFIG.gap,
							maxToasts: TOAST_CONFIG.maxToasts,
							ariaLive: "polite"
						}),
						NgpToastManager
					],
					this.injector
				);
				this.toastInjector = injector;
				const manager = injector.get(NgpToastManager);
				this.manager = manager;
				this.loading = null;
				this.waiting.splice(0).forEach(task => task(manager));
			})
			.catch(() => {
				this.loading = null;
			});
	}
}
