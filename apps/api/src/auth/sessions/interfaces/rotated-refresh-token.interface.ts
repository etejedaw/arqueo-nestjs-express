import { IssuedRefreshToken } from "./issued-refresh-token.interface";

export interface RotatedRefreshToken {
	userId: string;
	replacement: IssuedRefreshToken;
}
