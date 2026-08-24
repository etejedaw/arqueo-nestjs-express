export const VALIDATION_MESSAGES: Partial<Record<string, string>> = {
	hasNullCharacter: "Tiene un carácter que no se puede guardar",
	isAlphanumeric: "Solo puede tener letras y números",
	isBoolean: "Debe ser verdadero o falso",
	isEmail: "Debe ser un email válido",
	isIn: "No es una opción válida",
	isInt: "Debe ser un número entero",
	isNotEmpty: "Es obligatorio",
	isString: "Debe ser texto",
	matches: "No tiene el formato correcto",
	max: "Es mayor que el máximo permitido",
	maxLength: "Es demasiado largo",
	min: "Es menor que el mínimo permitido",
	minLength: "Es demasiado corto",
	whitelistValidation: "Este campo no está permitido"
};

export const DEFAULT_VALIDATION_MESSAGE = "No es un valor válido";
