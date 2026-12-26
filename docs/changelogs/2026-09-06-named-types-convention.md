# Convención de tipos con nombre

**Released:** 2026-09-06

## Summary

Se fija que las firmas no escriban composiciones con utilidades de TypeScript en línea, sino un tipo con nombre en su propio archivo: una interfaz bajo `interfaces/` si agrega campos, o un alias bajo `types/` si solo recorta otro tipo, porque una interfaz sin miembros propios no pasa el lint. El código existente se ajusta sin cambios de comportamiento.

## Highlights

- Regla documentada en `docs/architecture.md`, con su razón.
- Tipos nuevos `RoleHolder`, `AuthDecorator`, `ShareableItem`, `GeneratedPassword` y `ExpiresIn`.

## Changed

- `roleOf` y `can` reciben `RoleHolder`, y `Auth()` devuelve `AuthDecorator`.
- `calculateItemShare` y `totalItemShare` usan `ShareableItem`.
- `AdminController.resetPassword` devuelve `GeneratedPassword`.
- `ExpiresIn` sale de `auth.config.ts` a `expires-in.type.ts`.

## Migration

- El código nuevo debe nombrar estos tipos según la convención.

## Files of interest

- `docs/architecture.md`
- `src/auth/types/role-holder.type.ts`
- `src/auth/types/auth-decorator.type.ts`
- `src/transactions/types/shareable-item.type.ts`
- `src/admin/interfaces/generated-password.interface.ts`
- `src/common/config/expires-in.type.ts`

## Commits

- `9ef4089` — docs(architecture): name composite types built with typescript utilities
- `e399e0c` — refactor(auth): name the role holder type used by the permissions
- `ee10c9e` — refactor(auth): name the type returned by the auth decorator
- `b6438e0` — refactor(transactions): name the shareable item type of the share helper
- `5f71bf5` — refactor(admin): name the generated password returned by the reset
- `8879e26` — refactor(config): move the expires in type to its own file
- `16b37d0` — docs(architecture): keep types that only narrow another as aliases in types
