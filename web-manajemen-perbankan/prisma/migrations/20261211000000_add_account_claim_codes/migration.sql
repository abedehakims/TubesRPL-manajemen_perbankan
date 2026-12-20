CREATE TABLE "AccountClaim" (
    "noRekening" TEXT NOT NULL PRIMARY KEY,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AccountClaim_noRekening_fkey" FOREIGN KEY ("noRekening") REFERENCES "Rekening" ("noRekening") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AccountClaim_expiresAt_idx" ON "AccountClaim"("expiresAt");
