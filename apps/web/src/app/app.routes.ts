import { type Routes } from "@angular/router";

import { authGuard } from "./core/guards/auth.guard";
import { guestGuard } from "./core/guards/guest.guard";
import {
	isMonthPath,
	monthTitle,
	redirectToCurrentMonth
} from "./features/months/month-route";

export const routes: Routes = [
	{
		path: "login",
		title: "Iniciar sesión · Arqueo",
		canActivate: [guestGuard],
		loadComponent: () =>
			import("./features/auth/login/login").then(m => m.Login)
	},
	{
		path: "",
		canActivate: [authGuard],
		loadComponent: () => import("./layout/layout").then(m => m.Layout),
		children: [
			{
				path: "",
				pathMatch: "full",
				redirectTo: redirectToCurrentMonth
			},
			{
				path: "months/:year/:month",
				canMatch: [isMonthPath],
				title: monthTitle,
				loadComponent: () =>
					import("./features/months/month-page/month-page").then(
						m => m.MonthPage
					)
			},
			{
				path: "contacts",
				title: "Contactos · Arqueo",
				loadComponent: () =>
					import("./features/contacts/contacts-page/contacts-page").then(
						m => m.ContactsPage
					)
			},
			{
				path: "403",
				title: "Sin acceso · Arqueo",
				loadComponent: () =>
					import("./features/error-pages/forbidden").then(
						m => m.Forbidden
					)
			},
			{
				path: "**",
				title: "Página no encontrada · Arqueo",
				loadComponent: () =>
					import("./features/error-pages/not-found").then(
						m => m.NotFound
					)
			}
		]
	}
];
