import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { UiButton, type UiButtonVariant } from "./ui-button";

@Component({
	imports: [UiButton],
	template: `
		<button uiButton [variant]="variant()" [block]="block()">
			Guardar
		</button>
		<a uiButton variant="secondary" size="lg" href="/inicio">Ir</a>
	`
})
class Host {
	readonly variant = signal<UiButtonVariant>("primary");
	readonly block = signal(false);
}

describe("UiButton", () => {
	function render() {
		const fixture = TestBed.createComponent(Host);
		fixture.detectChanges();
		const root = fixture.nativeElement as HTMLElement;
		return {
			fixture,
			button: root.querySelector("button") as HTMLButtonElement,
			link: root.querySelector("a") as HTMLAnchorElement
		};
	}

	it("is a primary medium button by default that does not stretch", () => {
		const { button } = render();

		expect(button.classList).toContain("ui-button");
		expect(button.getAttribute("data-variant")).toBe("primary");
		expect(button.getAttribute("data-size")).toBe("md");
		expect(button.hasAttribute("data-block")).toBe(false);
	});

	it.each<UiButtonVariant>(["secondary", "ghost"])(
		"switches to the %s variant",
		variant => {
			const { fixture, button } = render();
			fixture.componentInstance.variant.set(variant);
			fixture.detectChanges();

			expect(button.getAttribute("data-variant")).toBe(variant);
		}
	);

	it("takes the full width when asked to", () => {
		const { fixture, button } = render();
		fixture.componentInstance.block.set(true);
		fixture.detectChanges();

		expect(button.hasAttribute("data-block")).toBe(true);
	});

	it("styles links as buttons too, keeping their href", () => {
		const { link } = render();

		expect(link.classList).toContain("ui-button");
		expect(link.getAttribute("data-variant")).toBe("secondary");
		expect(link.getAttribute("data-size")).toBe("lg");
		expect(link.getAttribute("href")).toBe("/inicio");
	});
});
