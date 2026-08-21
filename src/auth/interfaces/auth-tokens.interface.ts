import { IssuedRefreshToken } from "../sessions/interfaces/issued-refresh-token.interface";

export interface AuthTokens {
	accessToken: string;
	refreshToken: IssuedRefreshToken;
}
