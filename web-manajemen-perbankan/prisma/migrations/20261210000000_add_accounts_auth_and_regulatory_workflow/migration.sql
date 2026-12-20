ALTER TABLE "Nasabah" ADD COLUMN "email" TEXT;
CREATE UNIQUE INDEX "Nasabah_email_key" ON "Nasabah"("email");

ALTER TABLE "Rekening" ADD COLUMN "saldoDitahan" REAL NOT NULL DEFAULT 0.0;

ALTER TABLE "Transaksi" ADD COLUMN "mencurigakan" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Transaksi" ADD COLUMN "alasanMencurigakan" TEXT;

CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "nasabahId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "User_nasabahId_fkey" FOREIGN KEY ("nasabahId") REFERENCES "Nasabah" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_nasabahId_key" ON "User"("nasabahId");

CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");
CREATE INDEX "Session_userId_expiresAt_idx" ON "Session"("userId", "expiresAt");

CREATE TABLE "Laporan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "target" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DIAJUKAN',
    "dibuatOleh" TEXT NOT NULL,
    "ringkasanJson" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Laporan_dibuatOleh_fkey" FOREIGN KEY ("dibuatOleh") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Laporan_status_createdAt_idx" ON "Laporan"("status", "createdAt");

CREATE TABLE "LaporanItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "laporanId" TEXT NOT NULL,
    "transaksiId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'MENUNGGU',
    "catatanAdmin" TEXT,
    "penjelasanManajer" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LaporanItem_laporanId_fkey" FOREIGN KEY ("laporanId") REFERENCES "Laporan" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LaporanItem_transaksiId_fkey" FOREIGN KEY ("transaksiId") REFERENCES "Transaksi" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "LaporanItem_laporanId_transaksiId_key" ON "LaporanItem"("laporanId", "transaksiId");
CREATE INDEX "LaporanItem_laporanId_status_idx" ON "LaporanItem"("laporanId", "status");

CREATE TABLE "Notifikasi" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "rolePenerima" TEXT NOT NULL,
    "pesan" TEXT NOT NULL,
    "laporanId" TEXT,
    "dibacaAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notifikasi_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Notifikasi_laporanId_fkey" FOREIGN KEY ("laporanId") REFERENCES "Laporan" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Notifikasi_rolePenerima_dibacaAt_createdAt_idx" ON "Notifikasi"("rolePenerima", "dibacaAt", "createdAt");

CREATE TABLE "KontakLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nasabahId" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "transaksiId" TEXT,
    "emailSentAt" DATETIME,
    "callDueAt" DATETIME,
    "calledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KontakLog_nasabahId_fkey" FOREIGN KEY ("nasabahId") REFERENCES "Nasabah" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "KontakLog_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "KontakLog_transaksiId_fkey" FOREIGN KEY ("transaksiId") REFERENCES "Transaksi" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "KontakLog_callDueAt_calledAt_idx" ON "KontakLog"("callDueAt", "calledAt");
