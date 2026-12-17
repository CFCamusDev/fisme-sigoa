-- Permitir al rol de aplicación sigoa_app leer _prisma_migrations para que pg_dump complete backups íntegros (RS-075, HU-096 T-096-04)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'sigoa_app')
       AND to_regclass('public._prisma_migrations') IS NOT NULL THEN
        GRANT SELECT ON TABLE "_prisma_migrations" TO sigoa_app;
    END IF;
END $$;

-- Reversible / Down migration:
-- REVOKE SELECT ON TABLE "_prisma_migrations" FROM sigoa_app;
