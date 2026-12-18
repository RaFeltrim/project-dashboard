import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { isAuthorizedCronRequest } from "../../lib/cronAuth";

// ===================================================
// Segurança dos crons (/api/cron/*)
// Substitui tests/api/cron.test.ts, que ficava fora do
// include do Vitest e nunca executava. Prisma mockado:
// nenhum banco real, nenhum dado real.
// ===================================================

vi.mock("@prisma/client", () => ({
  PrismaClient: class {
    pluggyItem = { findMany: async () => [] };
    user = { findUnique: async () => null };
  },
  MotorType: {},
  InvoiceStatus: {},
  ImportBatchStatus: {},
  ImportSourceType: {},
  Prisma: {},
}));

// Import no topo (mock do Prisma acima é hoisted): o import dinâmico
// dentro do teste estourava o timeout de 5s carregando googleapis.
import { GET as syncOpenFinance } from "../../app/api/cron/sync-open-finance/route";
import { GET as processInvoices } from "../../app/api/cron/process-invoices/route";

const SECRET = "cron-secret-ficticio-de-teste";

function req(path: string, authorization?: string) {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: authorization ? { authorization } : {},
  });
}

describe("isAuthorizedCronRequest", () => {
  const original = process.env.CRON_SECRET;
  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  it("aceita Bearer com o CRON_SECRET correto", () => {
    process.env.CRON_SECRET = SECRET;
    expect(isAuthorizedCronRequest(req("/api/cron/x", `Bearer ${SECRET}`))).toBe(true);
  });

  it("barra sem header e com secret errado", () => {
    process.env.CRON_SECRET = SECRET;
    expect(isAuthorizedCronRequest(req("/api/cron/x"))).toBe(false);
    expect(isAuthorizedCronRequest(req("/api/cron/x", "Bearer errado"))).toBe(false);
    expect(isAuthorizedCronRequest(req("/api/cron/x", SECRET))).toBe(false);
  });

  it("fail-closed: sem CRON_SECRET no ambiente, nem 'Bearer undefined' entra", () => {
    delete process.env.CRON_SECRET;
    expect(isAuthorizedCronRequest(req("/api/cron/x", "Bearer undefined"))).toBe(false);
    expect(isAuthorizedCronRequest(req("/api/cron/x"))).toBe(false);
  });
});

describe("GET /api/cron/sync-open-finance", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = SECRET;
  });

  it("401 sem Authorization", async () => {
    const res = await syncOpenFinance(req("/api/cron/sync-open-finance"));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Unauthorized");
  });

  it("401 com secret errado", async () => {
    const res = await syncOpenFinance(req("/api/cron/sync-open-finance", "Bearer errado"));
    expect(res.status).toBe(401);
  });

  it("com secret correto passa da autenticação (200, sem itens Pluggy)", async () => {
    const res = await syncOpenFinance(req("/api/cron/sync-open-finance", `Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
  });
});

describe("GET /api/cron/process-invoices", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = SECRET;
    // Credenciais fictícias só para o construtor do GmailService não
    // lançar; nenhuma chamada de rede acontece (admin não encontrado).
    process.env.GMAIL_CLIENT_ID = "ficticio";
    process.env.GMAIL_CLIENT_SECRET = "ficticio";
    process.env.GMAIL_REFRESH_TOKEN = "ficticio";
  });

  it("401 sem Authorization (antes o endpoint era aberto)", async () => {
    const res = await processInvoices(req("/api/cron/process-invoices"));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Unauthorized");
  });

  it("401 com secret errado", async () => {
    const res = await processInvoices(req("/api/cron/process-invoices", "Bearer errado"));
    expect(res.status).toBe(401);
  });

  it("com secret correto passa da autenticação (404 admin ausente no mock)", async () => {
    const res = await processInvoices(req("/api/cron/process-invoices", `Bearer ${SECRET}`));
    expect(res.status).toBe(404);
  });
});
