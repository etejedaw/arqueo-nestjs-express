import { type HttpHandlerFn, type HttpRequest } from "@angular/common/http";
import { inject } from "@angular/core";

import { environment } from "../../../environments/environment";
import { AuthService } from "../services/auth";

function isApiRequest(url: string): boolean {
	return url.startsWith(`${environment.apiUrl}/`);
}

export function authInterceptor(
	req: HttpRequest<unknown>,
	next: HttpHandlerFn
) {
	const token = inject(AuthService).token();

	if (token && isApiRequest(req.url)) {
		req = req.clone({
			headers: req.headers.set("Authorization", `Bearer ${token}`)
		});
	}

	return next(req);
}
