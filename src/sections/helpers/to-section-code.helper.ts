export const SECTION_CODE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const FALLBACK_SECTION_CODE = "seccion";

export function toSectionCode(name: string): string {
	const slug = name
		.toLowerCase()
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");

	return slug || FALLBACK_SECTION_CODE;
}

export function pickFreeCode(base: string, taken: ReadonlySet<string>): string {
	if (!taken.has(base)) return base;

	let suffix = 2;
	while (taken.has(`${base}-${suffix}`)) suffix++;

	return `${base}-${suffix}`;
}
