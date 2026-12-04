import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import {
	UiIconButton,
	type UiIconButtonShape,
	type UiIconButtonSize
} from "./ui-icon-button";

@Component({
	imports: [UiIconButton],
	template: `
		<button
			uiIconButton
			[shape]="shape()"
			[size]="size()"
			aria-label="Cerrar"
		>
			x
		</button>
	`
})
class Host {
	readonly shape = signal<UiIconButtonShape>("rounded");
	readonly size = signal<UiIconButtonSize>("md");
}

describe("UiIconButton", () => {
	function render() {
		const fixture = TestBed.createComponent(Host);
		fixture.detectChanges();
		const button = (fixture.nativeElement as HTMLElement).querySelector(
			"button"
		) as HTMLButtonElement;
		return { fixture, button };
	}

	it("is a rounded medium icon button by default", () => {
		const { button } = render();

		expect(button.classList).toContain("ui-icon-button");
		expect(button.getAttribute("data-shape")).toBe("rounded");
		expect(button.getAttribute("data-size")).toBe("md");
		expect(button.getAttribute("aria-label")).toBe("Cerrar");
	});

	it("switches to the circle shape and the large size", () => {
		const { fixture, button } = render();
		fixture.componentInstance.shape.set("circle");
		fixture.componentInstance.size.set("lg");
		fixture.detectChanges();

		expect(button.getAttribute("data-shape")).toBe("circle");
		expect(button.getAttribute("data-size")).toBe("lg");
	});
});
