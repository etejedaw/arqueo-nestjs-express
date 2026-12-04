import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { UiFieldLabel } from "./ui-field-label";

@Component({
	imports: [UiFieldLabel],
	template: `<label uiFieldLabel for="email">Email</label>`
})
class Host {}

describe("UiFieldLabel", () => {
	it("styles the label as secondary text and keeps its target", () => {
		const fixture = TestBed.createComponent(Host);
		fixture.detectChanges();
		const label = (fixture.nativeElement as HTMLElement).querySelector(
			"label"
		) as HTMLLabelElement;

		expect(label.classList).toContain("text-fg-secondary");
		expect(label.classList).toContain("font-medium");
		expect(label.htmlFor).toBe("email");
	});
});
