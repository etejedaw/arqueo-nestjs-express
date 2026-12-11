import { TestBed } from "@angular/core/testing";

import { ProgressRing } from "./progress-ring";

describe("ProgressRing", () => {
	function ring(paid: number, total: number) {
		const fixture = TestBed.createComponent(ProgressRing);
		fixture.componentRef.setInput("paid", paid);
		fixture.componentRef.setInput("total", total);
		fixture.detectChanges();
		return (fixture.nativeElement as HTMLElement).querySelector(
			"[role=img]"
		) as HTMLElement;
	}

	it("names how many rows are paid and shows the count", () => {
		const element = ring(2, 4);

		expect(element.getAttribute("aria-label")).toBe("2 de 4 filas pagadas");
		expect(element.textContent?.replace(/\s/g, "")).toBe("2/4");
		expect(element.style.background).toContain("50%");
	});

	it("speaks in singular for one row and says so when there are none", () => {
		expect(ring(1, 1).getAttribute("aria-label")).toBe(
			"1 de 1 fila pagada"
		);
		const empty = ring(0, 0);
		expect(empty.getAttribute("aria-label")).toBe("Sin filas");
		expect(empty.style.background).toContain("0%");
	});
});
