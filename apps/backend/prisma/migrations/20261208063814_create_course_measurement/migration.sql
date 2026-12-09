-- CreateEnum
CREATE TYPE "CourseMeasurementStatus" AS ENUM ('IN_PROGRESS');

-- CreateTable
CREATE TABLE "course_measurements" (
    "id" TEXT NOT NULL,
    "courseOfferingId" TEXT NOT NULL,
    "instrumentId" TEXT NOT NULL,
    "status" "CourseMeasurementStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_measurements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_measurements_instrumentId_idx" ON "course_measurements"("instrumentId");

-- CreateIndex
CREATE UNIQUE INDEX "course_measurements_courseOfferingId_instrumentId_key" ON "course_measurements"("courseOfferingId", "instrumentId");

-- AddForeignKey
ALTER TABLE "course_measurements" ADD CONSTRAINT "course_measurements_courseOfferingId_fkey" FOREIGN KEY ("courseOfferingId") REFERENCES "course_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_measurements" ADD CONSTRAINT "course_measurements_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "instruments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
