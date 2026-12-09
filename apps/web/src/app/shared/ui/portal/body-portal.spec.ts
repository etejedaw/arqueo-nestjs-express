import {
	ChangeDetectionStrategy,
	Component,
	signal,
	type WritableSignal
} from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { injectBodyPortal } from "./body-portal";

@Component({
	selector: "ui-portal-probe",
	template: `<button type="button">Dentro del portal</button>`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class PortalProbe {
	constructor() {
		injectBodyPortal({ restoreFocus: true });
	}
}

@Component({
	imports: [PortalProbe],
	template: `<button type="button" id="opener">Abrir</button>
		@if (open()) {
			<ui-portal-probe />
		}`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class Host {
	readonly open: WritableSignal<boolean> = signal(false);
}

describe("injectBodyPortal", () => {
	it("moves the overlay to the body and gives the focus back when it leaves", async () => {
		const fixture = TestBed.createComponent(Host);
		document.body.appendChild(fixture.nativeElement);
		fixture.detectChanges();
		const opener = document.getElementById("opener")!;
		opener.focus();

		fixture.componentInstance.open.set(true);
		fixture.detectChanges();
		await fixture.whenStable();
		const probe = document.querySelector("ui-portal-probe")!;
		expect(probe.parentElement).toBe(document.body);
		probe.querySelector("button")!.focus();

		fixture.componentInstance.open.set(false);
		fixture.detectChanges();

		expect(document.querySelector("ui-portal-probe")).toBeNull();
		expect(document.activeElement).toBe(opener);
		fixture.nativeElement.remove();
	});
});
