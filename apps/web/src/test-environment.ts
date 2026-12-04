import "ng-primitives/toast";

import { afterEach, vi } from "vitest";

const LOADED_MACHINE_TEST_TIMEOUT_MS = 15_000;

vi.setConfig({ testTimeout: LOADED_MACHINE_TEST_TIMEOUT_MS });

if (!("getAnimations" in Element.prototype)) {
	Object.defineProperty(Element.prototype, "getAnimations", {
		configurable: true,
		value: () => []
	});
}

for (const method of ["scrollIntoView", "scrollBy", "scrollTo"] as const) {
	if (!(method in Element.prototype)) {
		Object.defineProperty(Element.prototype, method, {
			configurable: true,
			writable: true,
			value: () => undefined
		});
	}
}

afterEach(() => {
	document
		.querySelectorAll("[data-ngp-toast-container]")
		.forEach(container => container.remove());
});
