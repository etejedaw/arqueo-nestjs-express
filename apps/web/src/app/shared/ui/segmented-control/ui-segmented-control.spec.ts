import { TestBed } from "@angular/core/testing";

import { UiSegmentedControl } from "./ui-segmented-control";
import { type UiSegmentedOption } from "./ui-segmented-control.model";

const options: UiSegmentedOption[] = [
	{ value: "all", label: "All", count: 12 },
	{ value: "mine", label: "Mine", icon: "person", hint: "Only yours" },
	{ value: "none", label: "None", count: 0 }
];

describe("UiSegmentedControl", () => {
	function render(value = "all") {
		const fixture = TestBed.createComponent(UiSegmentedControl);
		fixture.componentRef.setInput("options", options);
		fixture.componentRef.setInput("label", "Scope");
		fixture.componentRef.setInput("value", value);
		fixture.detectChanges();
		return fixture;
	}

	function radios(fixture: ReturnType<typeof render>) {
		return Array.from(
			(fixture.nativeElement as HTMLElement).querySelectorAll(
				'[role="radio"]'
			)
		) as HTMLButtonElement[];
	}

	it("renders a labelled radiogroup with one radio per option", () => {
		const fixture = render();
		const group = (fixture.nativeElement as HTMLElement).querySelector(
			'[role="radiogroup"]'
		);

		expect(group?.getAttribute("aria-label")).toBe("Scope");
		expect(radios(fixture).map(radio => radio.textContent?.trim())).toEqual(
			["All 12", "person Mine", "None 0"]
		);
	});

	it("checks only the radio of the current value", () => {
		const fixture = render("mine");

		expect(
			radios(fixture).map(r => r.getAttribute("aria-checked"))
		).toEqual(["false", "true", "false"]);
	});

	it("exposes the hint as a title and omits it otherwise", () => {
		const fixture = render();

		expect(radios(fixture)[1].getAttribute("title")).toBe("Only yours");
		expect(radios(fixture)[0].hasAttribute("title")).toBe(false);
	});

	it("shows a zero count", () => {
		const fixture = render();

		expect(radios(fixture)[2].textContent).toContain("0");
	});

	it("updates the model when a radio is clicked", () => {
		const fixture = render();

		radios(fixture)[1].click();
		fixture.detectChanges();

		expect(fixture.componentInstance.value()).toBe("mine");
		expect(radios(fixture)[1].getAttribute("aria-checked")).toBe("true");
		expect(radios(fixture)[0].getAttribute("aria-checked")).toBe("false");
	});

	it("hides the labels for screen readers only and titles every radio in icon-only mode", () => {
		const fixture = render();
		fixture.componentRef.setInput("iconOnly", true);
		fixture.detectChanges();

		expect(
			radios(fixture).map(
				radio => radio.querySelector(".sr-only")?.textContent
			)
		).toEqual(["All", "Mine", "None"]);
		expect(
			radios(fixture).map(radio => radio.getAttribute("title"))
		).toEqual(["All", "Only yours", "None"]);
	});

	it("shows the labels without a title by default", () => {
		const fixture = render();

		expect(radios(fixture)[0].querySelector(".sr-only")).toBeNull();
	});

	it("can act as a group of toggle buttons instead of radios", () => {
		const fixture = render("mine");
		fixture.componentRef.setInput("semantics", "toggle");
		fixture.detectChanges();
		const root = fixture.nativeElement as HTMLElement;
		const buttons = Array.from(root.querySelectorAll("button"));

		expect(
			root.querySelector('[role="group"]')?.getAttribute("aria-label")
		).toBe("Scope");
		expect(radios(fixture)).toHaveLength(0);
		expect(
			buttons.map(button => button.getAttribute("aria-pressed"))
		).toEqual(["false", "true", "false"]);
		expect(
			buttons.some(button => button.hasAttribute("aria-checked"))
		).toBe(false);
	});

	it("stretches into equal columns when it is a block", () => {
		const fixture = render();
		fixture.componentRef.setInput("block", true);
		fixture.detectChanges();
		const root = fixture.nativeElement as HTMLElement;
		const group = root.querySelector('[role="radiogroup"]')!;

		expect(root.classList).toContain("block");
		expect(group.classList).toContain("grid");
		expect(group.classList).toContain("auto-cols-fr");
		expect(group.classList).not.toContain("inline-flex");
	});
});
