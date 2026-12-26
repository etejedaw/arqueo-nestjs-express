# Limpieza de refresh tokens vencidos

**Released:** 2026-11-13

## Summary

Una tarea programada diaria borra los refresh tokens vencidos para que `refresh_tokens` no crezca sin límite. La tarea vive en el submódulo `sessions`, dueño de la tabla, y usa `@nestjs/schedule`. Solo borra los que vencieron hace más de un minuto, para no competir con una rotación que decide el vencimiento con el reloj de la API; los tokens rotados que siguen vigentes se conservan porque la detección de reuso los necesita.

## Highlights

- Borrado automático todos los días a las 3 AM.
- Margen de seguridad de 60 segundos sobre `expiresAt`.
- Cada corrida registra en el log cuántos tokens borró.

## Added

- Dependencia `@nestjs/schedule` y `ScheduleModule.forRoot()` en `AppModule`.
- `ExpiredSessionsCleanupService` en `SessionsModule`, con `@Cron(CronExpression.EVERY_DAY_AT_3AM)`.
- Tests unitarios y e2e de la limpieza.
- Regla de la tarea en `docs/architecture.md`.

## Files of interest

- `src/auth/sessions/expired-sessions-cleanup.service.ts`
- `src/auth/sessions/sessions.module.ts`
- `src/app.module.ts`
- `test/auth/sessions/expired-sessions-cleanup.e2e-spec.ts`

## Commits

- `8b27f06` — build(deps): add @nestjs/schedule
- `aa75dce` — feat(sessions): delete expired refresh tokens with a daily cron
- `81fbe9b` — test(sessions): cover the expired refresh tokens cleanup
- `3994b3c` — docs(architecture): document the expired refresh tokens cleanup
