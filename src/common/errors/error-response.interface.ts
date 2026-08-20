export interface ErrorBody {
	code: string;
	message: string;
	details?: unknown;
}

export interface ErrorResponse extends ErrorBody {
	statusCode: number;
}
