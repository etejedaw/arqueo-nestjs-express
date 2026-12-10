import { TestBed } from "@angular/core/testing";

import { UiSkeleton, type UiSkeletonVariant } from "./ui-skeleton";

describe("UiSkeleton", () => {
	function shape(variant?: UiSkeletonVariant) {
		const fixture = TestBed.createComponent(UiSkeleton);
		if (variant) {
			fixture.componentRef.setInput("variant", variant);
		}
		fixture.detectChanges();
		return (fixture.nativeElement as HTMLElement).querySelector("span")!;
	}

	it("pulses a rounded block that fills its host by default", () => {
		const block = shape();

		expect(block.classList).toContain("rounded-md");
		expect(block.classList).toContain("h-full");
		expect(block.className).toContain("skeletonPulse");
	});

	it("draws a circle or a text line on request", () => {
		expect(shape("circle").classList).toContain("rounded-full");
		const line = shape("text");
		expect(line.classList).toContain("h-3");
		expect(line.classList).not.toContain("h-full");
	});
});
