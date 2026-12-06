import { ChangeDetectionStrategy, Component } from "@angular/core";

import { ErrorPage } from "./error-page";

@Component({
	selector: "app-forbidden",
	imports: [ErrorPage],
	template: `
		<app-error-page
			code="403"
			icon="lock"
			heading="No tienes acceso"
			message="Tu cuenta no tiene permiso para ver esta página. Si crees que debería tenerlo, pídeselo a quien administra Arqueo."
		/>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class Forbidden {}
