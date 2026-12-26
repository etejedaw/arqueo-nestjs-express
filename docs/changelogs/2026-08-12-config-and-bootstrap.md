# Configuración validada y arranque de la API

**Released:** 2026-08-12

## Summary

La configuración se lee del entorno mediante namespaces `registerAs`, cada uno con una clase validada por `class-validator`: si una variable es inválida, la API no arranca y el error dice cuál. Sobre eso se armó el bootstrap común a toda la aplicación, con seguridad, validación, versionado y throttling aplicados de forma global y no endpoint por endpoint.

## Highlights

- Fallo temprano al arrancar con el detalle de la variable inválida.
- Rutas bajo `/api/v1` (prefijo `api` y versionado por URI).
- `helmet`, CORS configurable, `ValidationPipe` estricto y límite de 100 requests por minuto.

## Added

- `databaseConfig`, `appConfig` y `corsConfig`, con valores por defecto de desarrollo.
- Transforms `toStringArray` y `toBoolean` para leer listas y booleanos del entorno.
- `ValidationPipe` global con `whitelist`, `forbidNonWhitelisted` y `transform`.
- `ThrottlerGuard` registrado como `APP_GUARD`.
- `cookie-parser`, `helmet` y shutdown hooks en `main.ts`.
- `ConsoleLogger` con prefijo `Arqueo` y niveles según `NODE_ENV`.
- Spec de `databaseConfig` en `test/common/config/database.config.spec.ts`.

## Changed

- El puerto sale de `appConfig` en vez de leer `process.env` en `main.ts`.
- Los archivos de configuración se movieron de `src/config/` a `src/common/config/`.

## Fixed

- `databaseConfig` no tomaba los valores del entorno: faltaba `@Expose()` en sus propiedades.

## Migration

- Variables nuevas, documentadas en `.env.example`: `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`, `NODE_ENV` (`dev`, `prod` o `test`), `PORT`, `CORS_ORIGINS` y `CORS_CREDENTIALS`.
- Una variable definida pero vacía no toma el valor por defecto: hace fallar la validación.
- Con `CORS_ORIGINS` vacío se acepta cualquier origen.

## Files of interest

- `src/main.ts`
- `src/app.module.ts`
- `src/common/config/app.config.ts`
- `src/common/config/database.config.ts`
- `src/common/config/cors.config.ts`
- `src/common/config/env.transforms.ts`
- `.env.example`

## Commits

- `4789bae` — feat(config): add validated database connection config
- `8bb1c7f` — fix(config): read database values from the environment
- `4f86697` — feat(config): add validated app config
- `303c634` — refactor(bootstrap): read port from app config
- `76ad166` — docs(env): add app variables to env example
- `d75b110` — refactor(config): clarify validation error messages
- `2449f64` — feat(bootstrap): add global validation pipe and security middleware
- `d0945b9` — feat(app): register global throttler guard
- `5a146b8` — fix(config): include validation details in env config errors
- `2eb2412` — feat(config): add env value transforms
- `1e1940a` — feat(config): add cors config with per-environment origins
- `b309e27` — feat(bootstrap): apply cors config and enable uri versioning
- `371722b` — refactor(config): move config files under common directory
- `4e519a8` — feat(app): configure console logger per environment and api global prefix
- `ca84734` — chore(env): add cors variables to env example
- `6ec394d` — test(config): cover the database config
