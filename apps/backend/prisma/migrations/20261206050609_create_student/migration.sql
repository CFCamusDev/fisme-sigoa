-- CreateTable
CREATE TABLE "students" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "dni" TEXT,
    "email" TEXT,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "students_code_key" ON "students"("code");

-- CreateIndex
CREATE UNIQUE INDEX "students_dni_key" ON "students"("dni");

-- Restricciones de formato (HU-052, D3)
ALTER TABLE "students" ADD CONSTRAINT "students_code_check" CHECK (char_length("code") BETWEEN 1 AND 20);
ALTER TABLE "students" ADD CONSTRAINT "students_dni_check" CHECK ("dni" IS NULL OR "dni" ~ '^[0-9]{8}$');

-- Down manual:
-- DROP TABLE IF EXISTS "students";
