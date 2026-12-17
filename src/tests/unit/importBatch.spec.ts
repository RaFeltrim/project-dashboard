import { describe, expect, it } from "vitest";
import {
  diffImportItems,
  normalizeImportContent,
  sha256ImportContent,
  type ImportItem,
} from "../../lib/ledger/importBatch";

describe("sha256ImportContent", () => {
  it("mesmo conteúdo gera o mesmo hash (reimportação detectável)", () => {
    const content = "10 AGO Loja Exemplo 100,00\n11 AGO Mercado 50,00";
    expect(sha256ImportContent(content)).toBe(sha256ImportContent(content));
  });

  it("normaliza CRLF, espaços de fim de linha e bordas", () => {
    const a = "linha um\r\nlinha dois  \r\n";
    const b = "\nlinha um\nlinha dois\n";
    expect(normalizeImportContent(a)).toBe(normalizeImportContent(b));
    expect(sha256ImportContent(a)).toBe(sha256ImportContent(b));
  });

  it("conteúdo diferente no mesmo mês gera hash diferente", () => {
    const a = "fatura agosto - total 150,00";
    const b = "fatura agosto - total 151,00";
    expect(sha256ImportContent(a)).not.toBe(sha256ImportContent(b));
  });

  it("bytes de PDF idênticos geram o mesmo hash em qualquer rota", () => {
    const pdf = Buffer.from("%PDF-1.4 conteudo ficticio");
    expect(sha256ImportContent(pdf)).toBe(
      sha256ImportContent(Buffer.from(pdf)),
    );
    expect(sha256ImportContent(pdf)).not.toBe(
      sha256ImportContent(Buffer.from("%PDF-1.4 outro conteudo")),
    );
  });
});

describe("diffImportItems", () => {
  const existing: ImportItem[] = [
    { description: "Loja Exemplo", amountCents: 10000, date: "2026-08-10" },
    { description: "Mercado", amountCents: 5000, date: "2026-08-11" },
  ];

  it("separa novos de duplicados pela chave natural", () => {
    const diff = diffImportItems(
      [
        { description: "loja exemplo", amountCents: 10000, date: "2026-08-10", categoryName: "SUB_PESSOAL" },
        { description: "Farmácia", amountCents: 3000, date: "2026-08-12", categoryName: "SUB_PESSOAL" },
      ],
      existing,
    );
    expect(diff.duplicateItems).toHaveLength(1);
    expect(diff.newItems).toHaveLength(1);
    expect(diff.newItems[0].description).toBe("Farmácia");
  });

  it("respeita multiplicidade: 3 iguais com 2 existentes = 1 novo", () => {
    const item: ImportItem = {
      description: "Assinatura",
      amountCents: 1990,
      date: "2026-08-01",
      categoryName: "SUB_PESSOAL",
    };
    const diff = diffImportItems([item, item, item], [item, item]);
    expect(diff.duplicateItems).toHaveLength(2);
    expect(diff.newItems).toHaveLength(1);
  });

  it("parcela diferente não é duplicata", () => {
    const diff = diffImportItems(
      [
        {
          description: "Loja Exemplo",
          amountCents: 10000,
          date: "2026-08-10",
          installmentIndex: 2,
          installmentCount: 10,
          categoryName: "SUB_PESSOAL",
        },
      ],
      [
        {
          description: "Loja Exemplo",
          amountCents: 10000,
          date: "2026-08-10",
          installmentIndex: 1,
          installmentCount: 10,
        },
      ],
    );
    expect(diff.newItems).toHaveLength(1);
    expect(diff.duplicateItems).toHaveLength(0);
  });

  it("item novo sem dono entra em pendingOwnerItems", () => {
    const diff = diffImportItems(
      [
        { description: "Sem dono", amountCents: 1000, date: "2026-08-15" },
        { description: "Com dono", amountCents: 2000, date: "2026-08-15", categoryName: "MAE" },
      ],
      [],
    );
    expect(diff.pendingOwnerItems).toHaveLength(1);
    expect(diff.pendingOwnerItems[0].description).toBe("Sem dono");
  });
});
