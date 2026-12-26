# Rol en el perfil, límite de contraseña y secreto en producción

**Released:** 2026-09-11

## Summary

Ajustes sobre autenticación y cuentas: el usuario de sesión lleva su rol y el perfil propio lo publica, la API no arranca en producción con el secreto JWT por defecto y las contraseñas tienen un largo máximo. Además se consolidan las reglas repetidas de `docs/`.

## Highlights

- El perfil propio incluye `role` (`user` o `admin`).
- Con `NODE_ENV=prod` y el `JWT_ACCESS_SECRET` por defecto, el arranque falla.
- Las contraseñas admiten de 8 a 15 caracteres alfanuméricos.

## Added

- `role` en `AuthUser`, calculado por `JwtAuthGuard` con `roleOf`, y en `UserResponse` de `users`.
- Validación del secreto por defecto en `auth.config.ts`.

## Changed

- `PasswordPolicy` agrega `MaxLength(15)`.
- `docs/architecture.md` y `docs/business-rules.md` eliminan reglas duplicadas.

## Migration

- Definir un `JWT_ACCESS_SECRET` propio en producción antes de desplegar.
- Los formularios que definan una contraseña deben respetar el máximo de 15 caracteres.

## Files of interest

- `src/auth/guards/jwt-auth.guard.ts`
- `src/auth/interfaces/auth-user.interface.ts`
- `src/users/responses/user.response.ts`
- `src/common/config/auth.config.ts`
- `src/common/decorators/password-policy.decorator.ts`

## Commits

- `a8dad02` — docs(architecture): remove rules repeated across sections
- `d7eb7d3` — docs(business-rules): merge repeated rules on shares, items and totals
- `ffdd43c` — feat(auth): attach the role to the session user
- `ce0d85d` — test(auth): cover the role on the session user
- `d3848fb` — feat(users): expose the role in the own profile
- `124eb24` — test(users): cover the role in the own profile
- `28c1a2e` — docs(users): document the role in the profile requests
- `0cecc72` — feat(config): refuse to start in prod with the default jwt secret
- `0d7c5ac` — feat(common): limit passwords to 15 characters
- `6a45bd4` — test(users): cover the 15 character password limit
- `b35416c` — docs(users): document the 15 character password limit
