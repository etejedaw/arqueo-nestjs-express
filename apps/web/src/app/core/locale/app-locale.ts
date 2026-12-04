import { registerLocaleData } from "@angular/common";
import localeEsCl from "@angular/common/locales/es-CL";
import { DEFAULT_CURRENCY_CODE, LOCALE_ID, type Provider } from "@angular/core";

export const APP_LOCALE = "es-CL";
export const APP_CURRENCY = "CLP";

export function provideAppLocale(): Provider[] {
	registerLocaleData(localeEsCl, APP_LOCALE);
	return [
		{ provide: LOCALE_ID, useValue: APP_LOCALE },
		{ provide: DEFAULT_CURRENCY_CODE, useValue: APP_CURRENCY }
	];
}
