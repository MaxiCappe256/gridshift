-- Keep existing plan catalogs intact, including custom prices and codes.
INSERT INTO "plans" ("name", "code", "price", "description")
SELECT * FROM (VALUES
    ('Plan Básico', 'basico', 25000, 'Acceso estándar de entrenamiento'),
    ('Plan Pro', 'pro', 50000, 'Acceso completo con seguimiento')
) AS defaults
WHERE NOT EXISTS (SELECT 1 FROM "plans");
