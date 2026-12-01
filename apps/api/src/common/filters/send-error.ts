import type { ArgumentsHost } from "@nestjs/common";
import type { Response } from "express";

import type { ErrorResponse } from "../errors/error-response.interface";

export function sendError(host: ArgumentsHost, body: ErrorResponse): void {
	host.switchToHttp()
		.getResponse<Response>()
		.status(body.statusCode)
		.json(body);
}
