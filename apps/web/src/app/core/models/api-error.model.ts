export interface ApiValidationDetail {
	field: string;
	messages: string[];
}

export interface ApiErrorBody {
	statusCode: number;
	code: string;
	message: string;
	details?: ApiValidationDetail[];
}
