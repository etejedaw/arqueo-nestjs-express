# Autenticación con JWT y permisos por rol

**Released:** 2026-08-12

## Summary

Se entregó el login con access token JWT y la autorización por permisos. `@Auth()` combina `JwtAuthGuard`, que carga al usuario desde la base en cada request, y `PermissionsGuard`, que deriva el rol de `isAdmin` y lo compara con una tabla de permisos `recurso:acción`. Al no confiar en el contenido del token más allá del `sub`, una desactivación o un cambio de rol rigen desde la request siguiente. Se usó `@nestjs/jwt` con guards propios, sin Passport.

## Highlights

- `POST /api/v1/auth/login` devuelve `accessToken`.
- `GET /api/v1/users/me`, `PATCH /api/v1/users/me` y `PATCH /api/v1/users/me/password`.
- Los endpoints de `admin/users` exigen sesión y permisos.
- Si no hay administrador activo, la API crea `admin@arqueo.local` al arrancar y escribe su contraseña en el log.

## Added

- `AuthModule` con login, `authConfig` y `HashingService` (bcrypt, cost 12).
- Decoradores `@Auth()` y `@CurrentUser()`, `JwtAuthGuard` y `PermissionsGuard`.
- `ROLE_PERMISSIONS` con los roles `user` y `admin` en `auth.permissions.ts`; `manage` cubre todas las acciones de un recurso.
- `UsersController` con los endpoints del propio perfil.
- `InitialAdminService`, que corre en `onApplicationBootstrap`.
- Decoradores `@Trim()` y `@ToLowerCase()` para normalizar el email.
- `InvalidCredentialsError` (401), igual para email inexistente y contraseña errónea.
- Colección Bruno de `auth` y `users`, con las credenciales leídas de `docs/api/.env`, ignorado por git.

## Changed

- Un cuerpo que no pasa la validación del DTO responde 422.
- `HashingService` pasó a `src/common/hashing/` como `HashingModule`.
- `GET /auth/me` se movió a `GET /users/me`.
- El parámetro booleano de actividad en `UsersService` se reemplazó por el tipo `UserScope` (`active` o `all`).

## Removed

- `POST /auth/register`: las cuentas las crea el administrador.

## Migration

- Variables nuevas: `JWT_ACCESS_SECRET` y `JWT_ACCESS_EXPIRES_IN` (por defecto `1d`). En producción hay que definir el secreto, porque el valor por defecto está en el repo.
- Los clientes de `admin/users` deben enviar `Authorization: Bearer <token>` de un administrador; sin permiso se responde 403.

## Files of interest

- `src/auth/auth.service.ts`
- `src/auth/auth.permissions.ts`
- `src/auth/decorators/auth.decorator.ts`
- `src/auth/guards/jwt-auth.guard.ts`
- `src/auth/guards/permissions.guard.ts`
- `src/admin/initial-admin.service.ts`
- `src/users/users.controller.ts`
- `src/common/config/auth.config.ts`

## Commits

- `09a4553` — feat(auth): scaffold auth module with bcrypt hashing service
- `104cca0` — refactor(auth): use private readonly property for salt rounds
- `bdddec1` — feat(common): add trim and to lower case transform decorators
- `231000e` — feat(auth): add login and register endpoints
- `d333e82` — test(auth): add auth and hashing service specs
- `2db309b` — docs(api): add bruno collection for auth endpoints
- `49afc21` — fix(auth): reject blank password in create user dto
- `799d209` — style(auth): inline login user dto property decorators
- `cea3b6a` — test(common): add trim and to lower case decorator specs
- `2a86431` — refactor(auth): drop public register endpoint
- `aa88b84` — feat(auth): add change password dto
- `71361d0` — docs(api): replace register with admin create user request
- `6b2090d` — docs(api): use https in login request
- `a2f05e2` — feat(auth): map invalid credentials to unauthorized
- `ce500cf` — feat(app): answer 422 when the body fails dto validation
- `e1788bd` — feat(auth): serialize the login response
- `862611c` — feat(config): add jwt access token config
- `22f9e1d` — feat(auth): return a jwt access token on login
- `d4efd21` — docs(api): document the jwt returned by login
- `e8909e8` — docs(readme): describe the auth setup
- `f9006ee` — feat(auth): add jwt auth guard and decorators
- `aae0f36` — feat(auth): add get me endpoint
- `4f799af` — docs(api): document the get me endpoint
- `91bbcb9` — docs(readme): describe the protected endpoints
- `58aab54` — fix(users): replace the inverted active flag with an explicit scope
- `36a098d` — refactor(hashing): move the hashing service to a shared module
- `6269884` — feat(users): move get me to users and add profile and password endpoints
- `921f519` — docs(api): document the users me endpoints
- `ad3fd90` — docs(readme): drop the auth section
- `904c6bf` — feat(admin): create the initial admin on startup
- `4e3d170` — feat(admin): require a session on the admin endpoints
- `db37edd` — docs(api): document the bearer auth of the admin endpoints
- `767be6d` — feat(auth): add role permissions to the auth decorator
- `7a95781` — feat(admin): require permissions on the admin endpoints
- `d592f17` — feat(users): require permissions on the profile endpoints
- `c351434` — docs(api): document the permissions of the protected endpoints
- `14334c5` — docs(api): read the login credentials from a local env file
- `055c3ca` — docs(api): chain the admin requests through the created user id
- `4524871` — docs(api): clarify the auth and roles notes of the user endpoints
