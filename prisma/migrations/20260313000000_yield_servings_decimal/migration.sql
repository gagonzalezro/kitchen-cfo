-- AlterTable: Recipe.yieldServings from INTEGER to DECIMAL (supports values like 1.05)
ALTER TABLE "Recipe" ALTER COLUMN "yieldServings" SET DATA TYPE DECIMAL(65,30),
ALTER COLUMN "yieldServings" SET DEFAULT 1;
