import {
	Injectable,
	NestMiddleware,
	UnsupportedMediaTypeException
} from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Injectable()
export class JsonContentTypeMiddleware implements NestMiddleware {
	use(req: Request, _res: Response, next: NextFunction): void {
		if (hasBody(req) && !req.is("application/json"))
			throw new UnsupportedMediaTypeException();

		next();
	}
}

function hasBody(req: Request): boolean {
	return (
		req.headers["transfer-encoding"] !== undefined ||
		Number(req.headers["content-length"]) > 0
	);
}
