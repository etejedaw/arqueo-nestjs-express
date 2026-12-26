# Endurecimiento de usuarios y autenticación

**Released:** 2026-08-14

## Summary

Se cubrieron con e2e los flujos de autenticación, permisos, perfil y administración, y se cerraron los casos de entrada inesperada en esos módulos. Las colisiones por concurrencia se resuelven en la base con un insert que ignora duplicados, de modo que la respuesta es el error de dominio y no un 500. La política de contraseñas quedó como un decorador reutilizable, compatible con las contraseñas que genera el administrador.

## Highlights

- Suites e2e de `auth`, `users` y `admin`, incluidos el guard de sesión y los permisos.
- Política de contraseñas: mínimo 8 caracteres, solo letras y dígitos ASCII.
- Nombre de usuario recortado y con máximo de 80 caracteres.

## Added

- Decorador `@PasswordPolicy()` en `src/common/decorators/`.
- `test/auth/auth.e2e-spec.ts`, `test/users/users.e2e-spec.ts` y `test/admin/admin.e2e-spec.ts`.
- Helpers e2e para usuarios con contraseña real y tokens a medida.

## Changed

- `ChangePasswordDto` aplica la política de contraseñas en `PATCH /api/v1/users/me/password`.
- Las apps de los e2e escuchan en `127.0.0.1`, para no llegar a otro servidor local.

## Fixed

- Un token cuyo `sub` no es un UUID responde 401.
- `name` en `null` ya no pasa la validación al editar el perfil.
- Crear dos usuarios con el mismo email en paralelo responde 409 en vez de 500.

## Migration

- Los clientes que cambian la contraseña deben cumplir la política nueva; si no, reciben 422.

## Files of interest

- `src/auth/guards/jwt-auth.guard.ts`
- `src/users/users.service.ts`
- `src/users/dto/update-profile.dto.ts`
- `src/admin/dto/create-user.dto.ts`
- `src/common/decorators/password-policy.decorator.ts`
- `test/auth/auth.e2e-spec.ts`

## Commits

- `db78aa5` — test(e2e): add users with a real password and custom tokens to the helpers
- `45fd043` — fix(auth): reject tokens whose subject is not a uuid
- `77aba06` — fix(users): trim the profile name, cap its length and reject null
- `527e04d` — fix(admin): trim the user name and cap its length
- `85009ea` — fix(users): answer 409 instead of 500 when the same email is created in parallel
- `5449761` — docs(api): document the trimmed and capped user name
- `2f402ed` — test(auth): add the auth, session guard and permissions e2e tests
- `ef52d6c` — test(users): add the users e2e tests
- `429b61a` — test(admin): add the admin users e2e tests
- `9c571e2` — test(admin): expect the trimmed user name capped at 80 characters
- `49b93f2` — test(e2e): listen on 127.0.0.1 so requests never reach another local server
- `657c876` — feat(users): validate the new password with a basic password policy
- `be07028` — test(users): expect the password policy in the users e2e tests
- `c4244b0` — docs(users): document the password policy
