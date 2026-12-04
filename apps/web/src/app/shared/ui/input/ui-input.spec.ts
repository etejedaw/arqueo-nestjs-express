import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { UiInput } from "./ui-input";

@Component({
	imports: [UiInput],
	template: `
		<label for="email">Email</label>
		<input uiInput id="email" type="email" />
	`
})
class Host {}

describe("UiInput", () => {
	it("styles the native input and keeps the id its label points to", () => {
		const fixture = TestBed.createComponent(Host);
		fixture.detectChanges();
		const field = (fixture.nativeElement as HTMLElement).querySelector(
			"input"
		) as HTMLInputElement;

		expect(field.classList).toContain("ui-input");
		expect(field.id).toBe("email");
		expect(field.labels?.[0]?.textContent).toBe("Email");
	});
});
