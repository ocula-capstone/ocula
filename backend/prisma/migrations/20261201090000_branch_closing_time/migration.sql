-- Closing time per branch (HH:mm, Manila). The daily no-show job uses it.
ALTER TABLE "branches" ADD COLUMN "closing_time" TEXT NOT NULL DEFAULT '17:00';
