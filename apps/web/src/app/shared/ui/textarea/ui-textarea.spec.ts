import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { UiTextarea } from "./ui-textarea";

@Component({
	imports: [UiTextarea],
	template: `<textarea uiTextarea id="notes" [disabled]="true"></textarea>`
})
class Host {}

describe("UiTextarea", () => {
	it("styles the native textarea as a design system input and keeps its id", () => {
		const fixture = TestBed.createComponent(Host);
		fixture.detectChanges();
		const textarea = (fixture.nativeElement as HTMLElement).querySelector(
			"textarea"
		)!;

		expect(textarea.classList).toContain("ui-input");
		expect(textarea.id).toBe("notes");
		expect(textarea.hasAttribute("data-disabled")).toBe(true);
	});
});
