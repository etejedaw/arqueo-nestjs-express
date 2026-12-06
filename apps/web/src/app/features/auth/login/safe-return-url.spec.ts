import { safeReturnUrl } from "./safe-return-url";

describe("safeReturnUrl", () => {
	it("keeps an internal path with its query and fragment", () => {
		expect(safeReturnUrl("/403?from=home#top")).toBe("/403?from=home#top");
	});

	it.each([
		[null],
		[""],
		["https://evil.example/phish"],
		["//evil.example"],
		["/\\evil.example"],
		["javascript:alert(1)"]
	])("sends %s to the home page", raw => {
		expect(safeReturnUrl(raw)).toBe("/");
	});

	it("never returns to the login page itself", () => {
		expect(safeReturnUrl("/login?returnUrl=%2F403")).toBe("/");
	});
});
