import { describe, it, expect, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { GET as syncOpenFinance } from "../../src/app/api/cron/sync-open-finance/route";
import { GET as processInvoices } from "../../src/app/api/cron/process-invoices/route";

const originalSecret = process.env.CRON_SECRET;

afterEach(() => {
  if (originalSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = originalSecret;
});

function req(path: string, authorization?: string) {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: authorization ? { Authorization: authorization } : {},
  });
}

describe("Cron security (fail-closed)", () => {
  it("sync-open-finance barra request sem CRON_SECRET", async () => {
    process.env.CRON_SECRET = "segredo-teste";
    const response = await syncOpenFinance(req("/api/cron/sync-open-finance"));
    expect(response.status).toBe(401);
  });

  it("process-invoices barra request sem CRON_SECRET (não dispara Gmail/Gemini)", async () => {
    process.env.CRON_SECRET = "segredo-teste";
    const response = await processInvoices(req("/api/cron/process-invoices"));
    expect(response.status).toBe(401);
  });

  it("sem CRON_SECRET no ambiente, 'Bearer undefined' não passa em nenhum cron", async () => {
    delete process.env.CRON_SECRET;
    const sync = await syncOpenFinance(
      req("/api/cron/sync-open-finance", "Bearer undefined"),
    );
    expect(sync.status).toBe(401);
    const invoices = await processInvoices(
      req("/api/cron/process-invoices", "Bearer undefined"),
    );
    expect(invoices.status).toBe(401);
  });

  it("sync-open-finance aceita o CRON_SECRET correto (não retorna 401)", async () => {
    process.env.CRON_SECRET = "segredo-teste";
    // Sem banco no teste unitário a rota pode retornar 500; o que importa
    // é não barrar na autenticação.
    const response = await syncOpenFinance(
      req("/api/cron/sync-open-finance", "Bearer segredo-teste"),
    );
    expect(response.status).not.toBe(401);
  });
});
