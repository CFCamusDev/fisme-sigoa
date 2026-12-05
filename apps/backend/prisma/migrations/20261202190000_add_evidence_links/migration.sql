-- AlterEnum
ALTER TYPE "EvidenceKind" ADD VALUE 'LINK';

-- AlterTable
ALTER TABLE "evidences" ADD COLUMN "linkUrl" TEXT,
ALTER COLUMN "storedFileId" DROP NOT NULL,
ALTER COLUMN "fileName" DROP NOT NULL;

-- Una evidencia es un archivo (storedFileId y fileName) o un enlace (linkUrl), nunca ambos ni ninguno.
ALTER TABLE "evidences" ADD CONSTRAINT "evidences_file_or_link_check" CHECK (
  ("linkUrl" IS NULL AND "storedFileId" IS NOT NULL AND "fileName" IS NOT NULL)
  OR ("linkUrl" IS NOT NULL AND "storedFileId" IS NULL AND "fileName" IS NULL)
);
