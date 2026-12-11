export const DESCRIPTION_MAX_LENGTH = 200;

// any letter or digit in any alphabet, like "Arriendo", "CMR" or "2x1"
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

export function lacksLetterOrDigit(text: string): boolean {
	return text.trim() !== "" && !LETTER_OR_DIGIT.test(text);
}
