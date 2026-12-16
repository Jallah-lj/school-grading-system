-- Limit guesses per password reset code. Codes are now stored as keyed hashes.
ALTER TABLE "PasswordResetCode" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

-- Codes issued before this change were stored in plain text. Cancel and blank them.
UPDATE "PasswordResetCode" SET "code" = '', "usedAt" = COALESCE("usedAt", CURRENT_TIMESTAMP);
