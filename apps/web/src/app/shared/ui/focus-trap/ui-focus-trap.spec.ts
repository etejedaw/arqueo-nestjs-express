import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { UiFocusTrap } from "./ui-focus-trap";

@Component({
	imports: [UiFocusTrap],
	template: `<section uiFocusTrap (escape)="escapes.push($event.key)">
		<button type="button">Dentro</button>
	</section>`
})
class Host {
	readonly escapes: string[] = [];
}

describe("UiFocusTrap", () => {
	it("reports Escape pressed inside the trapped region", () => {
		const fixture = TestBed.createComponent(Host);
		fixture.detectChanges();
		const button = (fixture.nativeElement as HTMLElement).querySelector(
			"button"
		)!;

		button.dispatchEvent(
			new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
		);
		button.dispatchEvent(
			new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
		);

		expect(fixture.componentInstance.escapes).toEqual(["Escape"]);
	});
});
