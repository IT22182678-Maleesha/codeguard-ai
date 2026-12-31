-- AlterTable
ALTER TABLE "GitHubIntegration" ADD COLUMN     "accessTokenExpiresAt" TIMESTAMP(3),
ADD COLUMN     "refreshTokenCiphertext" TEXT;
