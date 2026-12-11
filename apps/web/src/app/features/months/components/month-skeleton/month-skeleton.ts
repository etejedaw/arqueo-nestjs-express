import { ChangeDetectionStrategy, Component } from "@angular/core";

import { UiSkeleton } from "../../../../shared/ui";

@Component({
	selector: "app-month-skeleton",
	imports: [UiSkeleton],
	template: `
		<div aria-hidden="true">
			<div
				class="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-6 pt-7 pb-5 max-sm:grid-cols-1 max-sm:pt-4"
			>
				<div>
					<ui-skeleton variant="text" class="w-40" />
					<ui-skeleton class="mt-2 h-14 w-72 max-w-full" />
					<ui-skeleton variant="text" class="mt-3 w-96 max-w-full" />
				</div>
				<div class="flex gap-2">
					<ui-skeleton class="h-9 w-32" />
					<ui-skeleton class="h-9 w-32 max-sm:hidden" />
				</div>
			</div>
			<ui-skeleton class="h-3.5 rounded-full" />
			<div class="mt-2.5 flex gap-4">
				@for (legend of legends; track legend) {
					<ui-skeleton variant="text" class="w-20" />
				}
			</div>
			<ui-skeleton class="mt-3.5 mb-7 h-7 w-44 rounded-full" />
			<div
				class="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start gap-7 max-[899px]:grid-cols-1"
			>
				@for (column of columns; track column) {
					<div>
						<div
							class="mb-3.5 flex items-baseline justify-between border-b-2 border-line px-1 pb-2.5"
						>
							<ui-skeleton variant="text" class="w-24" />
							<ui-skeleton variant="text" class="w-28" />
						</div>
						<div class="grid gap-3.5">
							@for (card of cards; track card) {
								<div
									class="rounded-card border border-line bg-surface"
								>
									<div
										class="flex items-center gap-3 px-4 py-3.5"
									>
										<ui-skeleton
											variant="circle"
											class="size-[30px]"
										/>
										<ui-skeleton
											variant="text"
											class="w-28 flex-1"
										/>
										<ui-skeleton
											variant="text"
											class="w-24"
										/>
									</div>
									@for (row of rows; track row) {
										<div
											class="flex min-h-12 items-center gap-3 border-t border-line px-3"
										>
											<ui-skeleton class="size-5" />
											<ui-skeleton
												variant="text"
												class="flex-1"
											/>
											<ui-skeleton
												variant="text"
												class="w-20"
											/>
										</div>
									}
								</div>
							}
						</div>
					</div>
				}
			</div>
		</div>
		<p class="sr-only" role="status">Cargando el mes</p>
	`,
	host: { class: "block" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class MonthSkeleton {
	protected readonly legends = [0, 1, 2, 3];
	protected readonly columns = [0, 1];
	protected readonly cards = [0, 1];
	protected readonly rows = [0, 1, 2];
}
