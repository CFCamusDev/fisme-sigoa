-- CreateEnum
CREATE TYPE "StudentRecordStatus" AS ENUM ('PENDING', 'EVALUATED', 'NOT_EVALUATED');

-- CreateEnum
CREATE TYPE "NotEvaluatedReason" AS ENUM ('DID_NOT_SUBMIT', 'DISABLED', 'WITHDRAWN', 'OTHER');

-- CreateTable
CREATE TABLE "student_records" (
    "id" TEXT NOT NULL,
    "measurementId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "StudentRecordStatus" NOT NULL DEFAULT 'PENDING',
    "notEvaluatedReason" "NotEvaluatedReason",
    "notEvaluatedDetail" TEXT,
    "teacherComment" TEXT,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "student_records_studentId_idx" ON "student_records"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "student_records_measurementId_studentId_key" ON "student_records"("measurementId", "studentId");

-- AddForeignKey
ALTER TABLE "student_records" ADD CONSTRAINT "student_records_measurementId_fkey" FOREIGN KEY ("measurementId") REFERENCES "course_measurements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_records" ADD CONSTRAINT "student_records_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraints
ALTER TABLE "student_records" ADD CONSTRAINT "student_records_not_evaluated_reason_check" CHECK (("status" = 'NOT_EVALUATED') = ("notEvaluatedReason" IS NOT NULL));
ALTER TABLE "student_records" ADD CONSTRAINT "student_records_other_detail_required_check" CHECK ("notEvaluatedReason" IS NULL OR "notEvaluatedReason" <> 'OTHER' OR btrim(COALESCE("notEvaluatedDetail", '')) <> '');
ALTER TABLE "student_records" ADD CONSTRAINT "student_records_detail_only_other_check" CHECK (("notEvaluatedReason" = 'OTHER' AND "notEvaluatedDetail" IS NOT NULL) OR ("notEvaluatedReason" IS DISTINCT FROM 'OTHER' AND "notEvaluatedDetail" IS NULL));
