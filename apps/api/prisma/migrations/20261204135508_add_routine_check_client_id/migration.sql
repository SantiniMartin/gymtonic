/*
  Warnings:

  - A unique constraint covering the columns `[memberId,clientId]` on the table `RoutineCheck` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "RoutineCheck" ADD COLUMN     "clientId" VARCHAR(64);

-- CreateIndex
CREATE UNIQUE INDEX "RoutineCheck_memberId_clientId_key" ON "RoutineCheck"("memberId", "clientId");
