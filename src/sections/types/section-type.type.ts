export const SECTION_TYPES = ["income", "expense"] as const;
export type SectionType = (typeof SECTION_TYPES)[number];
