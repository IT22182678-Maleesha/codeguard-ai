/*
  Warnings:

  - Added the required column `sourceCode` to the `ReviewedFile` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "ReviewedFile" ADD COLUMN     "lineCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sourceCode" TEXT NOT NULL;
