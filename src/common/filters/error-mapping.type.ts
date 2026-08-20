import type { HttpStatus } from "@nestjs/common";

import type { DomainError } from "../errors/domain.error";

export type DomainErrorClass = abstract new (...args: never[]) => DomainError;

export type ErrorMapping = readonly [DomainErrorClass, HttpStatus];
