import { computed, Directive, input } from "@angular/core";

export type UiEyebrowTone = "muted" | "brand";

const TONE_CLASSES: Record<UiEyebrowTone, string> = {
	muted: "text-tiny tracking-[0.16em] text-fg-muted",
	brand: "text-caption tracking-[0.2em] text-brand"
};

@Directive({
	selector: "[uiEyebrow]",
	host: {
		class: "block font-semibold uppercase",
		"[class]": "toneClass()"
	}
})
export class UiEyebrow {
	readonly tone = input<UiEyebrowTone>("muted");

	protected readonly toneClass = computed(() => TONE_CLASSES[this.tone()]);
}
