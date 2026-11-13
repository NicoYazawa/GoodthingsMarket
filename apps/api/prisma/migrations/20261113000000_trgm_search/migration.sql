-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateIndex
CREATE INDEX "product_name_zh_trgm_idx" ON "Product" USING GIN (("nameI18n"->>'zh') gin_trgm_ops);
CREATE INDEX "product_name_en_trgm_idx" ON "Product" USING GIN (("nameI18n"->>'en') gin_trgm_ops);
