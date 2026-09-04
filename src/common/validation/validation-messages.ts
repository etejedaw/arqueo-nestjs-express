export const VALIDATION_MESSAGES: Partial<Record<string, string>> = {
	hasNullCharacter: "Contains a character that cannot be saved",
	isAlphanumeric: "Can only contain letters and numbers",
	isBoolean: "Must be true or false",
	isEmail: "Must be a valid email",
	isIn: "Is not a valid option",
	isInt: "Must be an integer",
	isNotEmpty: "Is required",
	isString: "Must be text",
	matches: "Does not have the correct format",
	max: "Is greater than the maximum allowed",
	maxLength: "Is too long",
	min: "Is less than the minimum allowed",
	minLength: "Is too short",
	whitelistValidation: "This field is not allowed"
};

export const DEFAULT_VALIDATION_MESSAGE = "Is not a valid value";
