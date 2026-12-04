-- AlterTable
ALTER TABLE "stakeholder_list_members" ADD COLUMN     "representativeDni" VARCHAR(8);

-- CreateIndex
CREATE UNIQUE INDEX "stakeholder_list_members_listId_representativeDni_key" ON "stakeholder_list_members"("listId", "representativeDni");
