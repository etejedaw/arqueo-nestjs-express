import { Expose } from "class-transformer";

export class SectionCodeResponse {
	@Expose() readonly code: string;
	@Expose() readonly name: string;
}
