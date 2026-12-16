-- Absent / excused / not submitted marks, and a history of mark changes.
-- Only adds things: existing marks keep their scores.

CREATE TYPE "MarkAbsence" AS ENUM ('ABSENT', 'EXCUSED', 'NOT_SUBMITTED');

ALTER TABLE "GradeEntry" ADD COLUMN "absence" "MarkAbsence";

CREATE TABLE "GradeChange" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "semesterId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "componentName" TEXT NOT NULL,
    "oldScore" DOUBLE PRECISION,
    "oldAbsence" "MarkAbsence",
    "newScore" DOUBLE PRECISION,
    "newAbsence" "MarkAbsence",
    "statusBefore" "GradeStatus",
    "reason" TEXT NOT NULL,
    "changedById" TEXT,
    "changedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GradeChange_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "GradeChange_classId_subjectId_semesterId_createdAt_idx" ON "GradeChange"("classId", "subjectId", "semesterId", "createdAt");
CREATE INDEX "GradeChange_studentId_idx" ON "GradeChange"("studentId");

ALTER TABLE "GradeChange" ADD CONSTRAINT "GradeChange_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same protection as every other table: not readable through Supabase's public Data API.
ALTER TABLE "GradeChange" ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "GradeChange" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "GradeChange" FROM authenticated;
  END IF;
END $$;
