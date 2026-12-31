-- AlterTable
ALTER TABLE "CodeReview" ADD COLUMN     "aiRecommendations" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "aiStatus" TEXT NOT NULL DEFAULT 'NOT_REQUESTED',
ADD COLUMN     "aiSummary" TEXT,
ADD COLUMN     "consentedAIAt" TIMESTAMP(3);
