import { ChangeDetectionStrategy, Component } from "@angular/core";

import { ErrorPage } from "./error-page";

@Component({
	selector: "app-not-found",
	imports: [ErrorPage],
	template: `
		<app-error-page
			code="404"
			icon="travel_explore"
			heading="Página no encontrada"
			message="Esta página no existe o cambió de lugar. Revisa la dirección o vuelve al inicio."
		/>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class NotFound {}
