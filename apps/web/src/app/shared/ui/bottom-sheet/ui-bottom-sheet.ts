import { NgTemplateOutlet } from "@angular/common";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output
} from "@angular/core";

import { UiFocusTrap } from "../focus-trap/ui-focus-trap";
import { UiIconButton } from "../icon-button/ui-icon-button";
import { UiEyebrow } from "../label/ui-eyebrow";
import { injectBodyPortal } from "../portal/body-portal";
import {
	UI_TONE_COLOR,
	UI_TONE_HALO_CLASS,
	UI_TONE_ICON_CLASS,
	type UiTone
} from "../tone/ui-tone";

export type UiBottomSheetVariant = "panel" | "menu";

let nextSheetId = 0;

const BACKDROP_OPENING_GRACE_MS = 400;

@Component({
	selector: "ui-bottom-sheet",
	imports: [UiEyebrow, NgTemplateOutlet, UiFocusTrap, UiIconButton],
	template: `
		<button
			type="button"
			class="fixed inset-0 z-[1000] ui-backdrop cursor-default border-0"
			[attr.aria-label]="'Cerrar ' + heading()"
			(click)="onBackdropClick()"
		></button>
		<section
			uiFocusTrap
			role="dialog"
			aria-modal="true"
			[attr.aria-label]="heading()"
			[attr.aria-describedby]="subheading() ? subtitleId : null"
			class="fixed inset-x-0 bottom-0 z-[1001] max-h-[85dvh] flex flex-col rounded-t-2xl bg-sidebar border-t border-line shadow-sheet pb-[env(safe-area-inset-bottom)] motion-safe:animate-[uiSheetUp_280ms_cubic-bezier(0.16,1,0.3,1)] sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[28rem] sm:bottom-6 sm:rounded-2xl sm:border"
			(escape)="onEscape($event)"
		>
			<div
				aria-hidden="true"
				class="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-line-hover"
			></div>
			@if (isPanel()) {
				<header
					class="flex items-start gap-3.5 px-5 pt-3 pb-4 mb-2 border-b border-line"
					[class]="haloClass"
					[style.--ui-tone]="toneColor()"
				>
					@if (icon()) {
						<span
							aria-hidden="true"
							class="shrink-0 inline-flex size-12 items-center justify-center rounded-xl ring-1 ring-inset shadow-tone-icon"
							[class]="iconToneClass()"
						>
							<span class="material-icons text-[22px]">{{
								icon()
							}}</span>
						</span>
					}
					<div class="flex-1 min-w-0">
						@if (eyebrow()) {
							<span uiEyebrow tone="brand">{{ eyebrow() }}</span>
						}
						<h2
							class="m-0 font-display text-xl font-bold tracking-tight leading-tight text-fg text-balance break-words"
						>
							{{ heading() }}
						</h2>
						@if (subheading()) {
							<p
								class="m-0 mt-1.5 text-sm text-fg-muted text-pretty"
								[id]="subtitleId"
							>
								{{ subheading() }}
							</p>
						}
					</div>
					<ng-container *ngTemplateOutlet="closeButton" />
				</header>
			} @else {
				<header class="flex items-center gap-3 px-5 pt-3 pb-2">
					<div class="flex-1 min-w-0">
						@if (eyebrow()) {
							<span uiEyebrow tone="brand">{{ eyebrow() }}</span>
						}
						<h2
							class="m-0 font-display text-lg font-semibold text-fg truncate"
						>
							{{ heading() }}
						</h2>
						@if (subheading()) {
							<p
								class="m-0 mt-0.5 text-xs text-fg-muted truncate"
								[id]="subtitleId"
							>
								{{ subheading() }}
							</p>
						}
					</div>
					<ng-container *ngTemplateOutlet="closeButton" />
				</header>
			}
			<ng-template #closeButton>
				<button
					uiIconButton
					size="lg"
					shape="circle"
					type="button"
					[class.-mt-1]="isPanel()"
					class="shrink-0 -mr-2"
					aria-label="Cerrar"
					(click)="closed.emit()"
				>
					<span aria-hidden="true" class="material-icons">close</span>
				</button>
			</ng-template>
			<div class="min-h-0 overflow-y-auto overscroll-contain px-3 pb-4">
				<ng-content />
			</div>
			<div
				class="empty:hidden shrink-0 flex items-center gap-2 px-5 py-3 border-t border-line [&>*]:flex-1 [&>.ui-button]:min-h-[44px]"
			>
				<ng-content select="[sheetFooter]" />
			</div>
		</section>
	`,
	host: { class: "relative z-[1000]" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UiBottomSheet {
	readonly heading = input.required<string>();
	readonly subheading = input<string | null>(null);
	readonly eyebrow = input<string | null>(null);
	readonly icon = input<string | null>(null);
	readonly tone = input<UiTone>("brand");
	readonly variant = input<UiBottomSheetVariant | null>(null);
	readonly closed = output<void>();

	protected readonly subtitleId = `ui-sheet-subtitle-${nextSheetId++}`;
	protected readonly haloClass = UI_TONE_HALO_CLASS;
	protected readonly isPanel = computed(
		() =>
			(this.variant() ?? (this.eyebrow() ? "panel" : "menu")) === "panel"
	);
	protected readonly iconToneClass = computed(
		() => UI_TONE_ICON_CLASS[this.tone()]
	);
	protected readonly toneColor = computed(() => UI_TONE_COLOR[this.tone()]);

	private readonly openedAt = performance.now();

	constructor() {
		injectBodyPortal({ restoreFocus: true });
	}

	protected onBackdropClick() {
		if (performance.now() - this.openedAt < BACKDROP_OPENING_GRACE_MS) {
			return;
		}
		this.closed.emit();
	}

	protected onEscape(event: KeyboardEvent) {
		event.stopPropagation();
		this.closed.emit();
	}
}
