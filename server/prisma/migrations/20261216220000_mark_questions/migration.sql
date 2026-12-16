-- Questions from students and parents about a published mark, answered by the teacher.
-- Only adds things.

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MARK_QUESTION';

CREATE TABLE "MarkQuestion" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "semesterId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "askedById" TEXT,
    "askedByName" TEXT NOT NULL,
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reply" TEXT,
    "repliedByName" TEXT,
    "repliedAt" TIMESTAMP(3),

    CONSTRAINT "MarkQuestion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MarkQuestion_classId_subjectId_idx" ON "MarkQuestion"("classId", "subjectId");
CREATE INDEX "MarkQuestion_studentId_semesterId_idx" ON "MarkQuestion"("studentId", "semesterId");

ALTER TABLE "MarkQuestion" ADD CONSTRAINT "MarkQuestion_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarkQuestion" ADD CONSTRAINT "MarkQuestion_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarkQuestion" ADD CONSTRAINT "MarkQuestion_classId_fkey" FOREIGN KEY ("classId") REFERENCES "ClassRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarkQuestion" ADD CONSTRAINT "MarkQuestion_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "Semester"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same protection as every other table: not readable through Supabase's public Data API.
ALTER TABLE "MarkQuestion" ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "MarkQuestion" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "MarkQuestion" FROM authenticated;
  END IF;
END $$;
