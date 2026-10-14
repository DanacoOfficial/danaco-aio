-- P0.2 (R2): email globalnie unikalny zamiast unikalnego per-tenant.
-- Login po samym email staje się deterministyczny (findUnique) — nie da się
-- trafić w arbitralnego użytkownika obcego tenanta.
-- Bezpieczne: zweryfikowano 0 duplikatów email cross-tenant przed migracją.

-- DropIndex
DROP INDEX "users_tenantId_email_key";

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
