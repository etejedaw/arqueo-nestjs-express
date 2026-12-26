# Cierre de sesiones al cambiar la contraseña

**Released:** 2026-09-16

## Summary

Cambiar la contraseña, por cuenta propia o con un reseteo del administrador, cierra todas las sesiones de la cuenta. `users` solo registra el momento del cambio en `password_changed_at`, con el reloj de la base, y `auth` rechaza los tokens anteriores, así `users` no depende de `auth`. La rotación bloquea la fila del usuario antes que la del token para que un reuso o un cambio simultáneo no dejen viva una sesión.

## Highlights

- Un access token emitido antes del cambio responde `401`.
- Un refresh con un token anterior al cambio se rechaza y borra todos los tokens del usuario.
- Quien cambia su contraseña debe volver a ingresar.

## Added

- Columna `users.password_changed_at` y migración `AddPasswordChangedAtToUsers`.
- `isIssuedBeforePasswordChange` en los helpers de refresh token, e interfaces `SessionOwner` y `VerifiedJwtPayload`.

## Changed

- `UsersService.updatePassword` sella `passwordChangedAt` con `CURRENT_TIMESTAMP`.
- `JwtAuthGuard` compara el `iat` del token con el momento del cambio, truncado a segundos.
- `SessionsService.rotate` bloquea al usuario antes de bloquear el token.
- `docs/architecture.md`, `docs/business-rules.md` y `docs/api/` describen el cierre de sesiones.

## Migration

- Aplicar la migración de `password_changed_at`.
- Los clientes deben volver a hacer login después de cambiar la contraseña.

## Files of interest

- `src/auth/guards/jwt-auth.guard.ts`
- `src/auth/sessions/sessions.service.ts`
- `src/auth/sessions/helpers/refresh-token.helper.ts`
- `src/users/users.service.ts`
- `src/database/migrations/1797882748188-AddPasswordChangedAtToUsers.ts`
- `docs/architecture.md`

## Commits

- `2fd54c3` — feat(users): add the password changed at column to users
- `82fc5d4` — feat(users): stamp the password change time with the database clock
- `26aee39` — feat(auth): reject access tokens issued before the last password change
- `d5fc897` — feat(auth): lock the user before rotating and reject refresh tokens older than the password change
- `c34d8ab` — test(helpers): allow signing access tokens with a past issue time
- `f7f95ae` — test(auth): cover session invalidation and the reuse race on refresh
- `f0dfa6c` — test(auth): expect 401 for tokens issued before a password reset
- `f939873` — test(users): expect a password change to close the current session
- `e097090` — test(admin): expect a password reset to close the user sessions
- `ca9015c` — docs(architecture): document session invalidation and the rotation lock order
- `bd8f44d` — docs(business-rules): close every session when the password changes
- `02656ea` — docs(api): document refresh rejection after a password change
- `e5e202a` — docs(api): state that a password reset closes every session
- `63950f4` — docs(api): list a later password change among the session guard 401 causes
- `2c1c6c9` — test(users): keep sequential change passwords within the 15 character limit
- `3e579c2` — docs(api): state that changing the password closes every session
