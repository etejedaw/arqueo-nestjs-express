# Sesiones con refresh token

**Released:** 2026-08-22

## Summary

El access token pasa a ser corto y la sesión se sostiene con un refresh token que viaja solo en una cookie `HttpOnly`, `Secure`, `SameSite=Strict` con `Path=/v1/auth`. El submódulo `auth/sessions` guarda cada token hasheado en `refresh_tokens` y lo rota en cada uso dentro de una transacción con bloqueo pesimista, lo que permite detectar el reuso de un token ya rotado y cerrar las sesiones del usuario.

## Highlights

- `POST /v1/auth/refresh` entrega un access token nuevo y rota la cookie.
- `POST /v1/auth/logout` revoca la sesión y borra la cookie.
- Reusar un token rotado cierra todas las sesiones del usuario, salvo dentro de una ventana de gracia de 30 segundos, que responde `409` para el caso de dos pestañas.
- Un usuario desactivado no puede refrescar.

## Added

- `SessionsModule` con `SessionsService`, la entidad `RefreshToken` y los helpers de generación, hash SHA-256 y vencimiento.
- Errores `INVALID_REFRESH_TOKEN` (`401`) y `REFRESH_TOKEN_ALREADY_ROTATED` (`409`).
- Migración `CreateRefreshTokensTable`.
- Variable de entorno `REFRESH_TOKEN_EXPIRES_IN_DAYS`, con 7 por defecto.

## Changed

- `POST /v1/auth/login` además entrega la cookie `refresh_token`.
- El valor por defecto de `JWT_ACCESS_EXPIRES_IN` baja de `1d` a `15m`.

## Migration

- Aplicar la migración que crea `refresh_tokens`.
- Los clientes deben renovar el access token con `/v1/auth/refresh` y llamar con credenciales para que viaje la cookie.
- Revisar `JWT_ACCESS_EXPIRES_IN` en los entornos que la definan y, si hace falta, ajustar `REFRESH_TOKEN_EXPIRES_IN_DAYS`.

## Files of interest

- `src/auth/sessions/sessions.service.ts`
- `src/auth/sessions/helpers/refresh-token.helper.ts`
- `src/auth/sessions/entities/refresh-token.entity.ts`
- `src/auth/auth.controller.ts`
- `src/auth/auth.service.ts`
- `src/common/config/auth.config.ts`
- `src/database/migrations/1797818558903-CreateRefreshTokensTable.ts`
- `docs/api/auth/Refresh.yml`

## Commits

- `82bd0a4` — feat(auth): shorten the access token and configure the refresh token lifetime
- `08e9584` — feat(auth): add the sessions submodule that stores and rotates refresh tokens
- `2695df6` — feat(database): create the refresh tokens table
- `54fcded` — feat(auth): issue the refresh token cookie and add the refresh and logout endpoints
- `bf9d532` — test(auth): add the refresh token helper tests and the sessions e2e tests
- `f6f75c9` — docs(api): document the refresh token cookie and the refresh and logout endpoints
- `d860bbb` — refactor(auth): map session errors to domain errors with stable codes
- `514dff6` — test(auth): move the sessions e2e tests to /v1 and expect their error codes
- `7b4e32f` — docs(api): document the auth error codes and drop the api prefix notes
