import type { JwtModuleOptions } from "@nestjs/jwt";

export type ExpiresIn = NonNullable<
	JwtModuleOptions["signOptions"]
>["expiresIn"];
