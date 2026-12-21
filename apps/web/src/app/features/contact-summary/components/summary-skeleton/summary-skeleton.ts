import { ChangeDetectionStrategy, Component } from "@angular/core";

import { UiSkeleton } from "../../../../shared/ui";

@Component({
	selector: "app-summary-skeleton",
	imports: [UiSkeleton],
	template: `
		<div aria-hidden="true">
			<div class="pt-3 pb-7">
				<ui-skeleton variant="text" class="w-40" />
				<ui-skeleton class="mt-2 h-9 w-52 max-w-full" />
				<ui-skeleton class="mt-3 h-14 w-72 max-w-full" />
				<ui-skeleton variant="text" class="mt-3 w-96 max-w-full" />
			</div>
			<div
				class="grid grid-cols-2 items-start gap-7 max-[899px]:grid-cols-1 max-[899px]:gap-3.5"
			>
				@for (group of groups; track group) {
					<div class="rounded-card border border-line bg-surface">
						<div class="flex items-center gap-3 px-4 py-3.5">
							<ui-skeleton variant="text" class="flex-1" />
							<ui-skeleton variant="text" class="w-24" />
						</div>
						@for (row of rows; track row) {
							<div
								class="flex min-h-12 items-center gap-3 border-t border-line px-4"
							>
								<ui-skeleton variant="text" class="flex-1" />
								<ui-skeleton variant="text" class="w-20" />
							</div>
						}
					</div>
				}
			</div>
		</div>
		<p class="sr-only" role="status">Cargando el resumen</p>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SummarySkeleton {
	protected readonly groups = [0, 1];
	protected readonly rows = [0, 1, 2];
}
