import { HttpErrorResponse } from "@angular/common/http";

import { apiErrorBody } from "./api-error";

export const NETWORK_ERROR_MESSAGE =
	"No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.";

export const ERROR_MESSAGES: Readonly<Record<string, string>> = {
	BAD_REQUEST: "La solicitud no es válida.",
	UNAUTHORIZED: "Tu sesión expiró. Vuelve a iniciar sesión.",
	FORBIDDEN: "No tienes permiso para hacer esto.",
	NOT_FOUND: "No encontramos lo que buscas.",
	PAYLOAD_TOO_LARGE: "Los datos enviados son demasiado grandes.",
	UNSUPPORTED_MEDIA_TYPE: "La solicitud no tiene un formato válido.",
	TOO_MANY_REQUESTS:
		"Demasiados intentos. Espera un momento y vuelve a intentarlo.",
	INTERNAL_ERROR:
		"Ocurrió un error inesperado. Inténtalo de nuevo más tarde.",
	VALIDATION_FAILED: "Revisa los datos: hay campos con valores no válidos.",
	INVALID_CREDENTIALS: "El email o la contraseña no son correctos.",
	INVALID_REFRESH_TOKEN: "Tu sesión expiró. Vuelve a iniciar sesión.",
	REFRESH_TOKEN_ALREADY_ROTATED:
		"Tu sesión se renovó en otra pestaña. Inténtalo de nuevo.",
	USER_NOT_FOUND: "El usuario no existe.",
	EMAIL_ALREADY_IN_USE: "Ya hay un usuario con ese email.",
	LAST_ADMIN: "La instancia no puede quedar sin un administrador activo.",
	CONTACT_NOT_FOUND: "El contacto no existe o está desactivado.",
	PERIOD_NOT_FOUND: "El mes no existe.",
	PERIOD_ALREADY_EXISTS: "Ese mes ya existe.",
	INVALID_PERIOD: "El mes está fuera del rango permitido.",
	SECTION_NOT_FOUND: "La sección no existe.",
	SECTION_CODE_ALREADY_IN_USE:
		"Este mes ya tiene una sección conectada con esa.",
	SECTION_NOT_EMPTY:
		"La sección tiene filas. Vacíala primero: mueve o elimina sus filas.",
	INVALID_SHARE: "La parte no es válida para ese tipo de reparto.",
	SUMMARY_OUT_OF_RANGE:
		"Un total del resumen del mes está fuera del rango permitido.",
	TRANSACTION_NOT_FOUND: "La fila ya no existe.",
	TRANSACTION_ITEM_NOT_FOUND: "El ítem ya no existe.",
	TRANSACTION_AMOUNT_FROM_ITEMS:
		"El monto de una fila con ítems es la suma de sus ítems.",
	TRANSACTION_AMOUNT_OUT_OF_RANGE:
		"La suma de los ítems está fuera del rango permitido.",
	TRANSACTION_SHARE_OUT_OF_RANGE:
		"La suma de las partes de los ítems está fuera del rango permitido.",
	INSTALLMENT_ALREADY_SET:
		"La fila ya está en cuotas, y las cuotas no se cambian una vez puestas.",
	TRANSACTION_ALREADY_IN_SERIES:
		"La fila se repite cada mes y no se puede pasar a cuotas."
};

export function errorMessage(error: unknown, fallback: string): string {
	if (error instanceof HttpErrorResponse && error.status === 0) {
		return NETWORK_ERROR_MESSAGE;
	}
	const body = apiErrorBody(error);
	if (!body) {
		return fallback;
	}
	return ERROR_MESSAGES[body.code] ?? body.message;
}
