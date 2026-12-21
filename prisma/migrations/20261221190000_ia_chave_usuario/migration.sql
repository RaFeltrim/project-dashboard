-- Chave de API de IA por usuário (BYOK), criptografada em repouso.
CREATE TABLE "AiProviderKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "encryptedKey" TEXT NOT NULL,
    "keyLast4" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AiProviderKey_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AiProviderKey_userId_provider_key" ON "AiProviderKey"("userId", "provider");
CREATE INDEX "AiProviderKey_userId_idx" ON "AiProviderKey"("userId");
ALTER TABLE "AiProviderKey" ADD CONSTRAINT "AiProviderKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
