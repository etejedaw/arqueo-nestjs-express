import { HttpErrorResponse } from "@angular/common/http";

import { type ToastService } from "../services/toast";
import { errorMessage } from "./error-messages";
import { isToastedByErrorInterceptor } from "./toasted-error-statuses";

export function reportHttpFailure(
	toast: Pick<ToastService, "error">,
	error: unknown,
	fallback: string
): void {
	if (!(error instanceof HttpErrorResponse)) {
		return;
	}
	if (isToastedByErrorInterceptor(error.status)) {
		return;
	}
	toast.error(errorMessage(error, fallback));
}
