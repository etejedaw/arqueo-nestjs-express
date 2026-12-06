const HOME_URL = "/";
const LOGIN_PATH = "/login";

export function safeReturnUrl(raw: string | null): string {
	if (
		!raw?.startsWith("/") ||
		raw.startsWith("//") ||
		raw.startsWith("/\\")
	) {
		return HOME_URL;
	}
	const path = raw.split(/[?#]/)[0];
	return path === LOGIN_PATH ? HOME_URL : raw;
}
