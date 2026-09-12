import { JwtPayload } from "./jwt-payload.interface";

export interface VerifiedJwtPayload extends JwtPayload {
	iat: number;
}
