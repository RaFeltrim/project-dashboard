import { describe, expect, it } from "vitest";
import {
  backupFileName,
  sanitizeForBackup,
  serializeBackup,
  transactionsToCsv,
} from "../../lib/ledger/backup";

const exportedAt = new Date("2026-12-17T03:00:00Z");

describe("serializeBackup", () => {
  it("gera JSON versionado com chaves ordenadas e datas ISO", () => {
    const json = serializeBackup(
      { id: "u1", email: "ficticio@exemplo.com", name: "Usuária Fictícia" },
      {
        transactions: [
          { id: "t1", amount: "49.90", occurredAt: new Date("2026-12-01T12:00:00Z") },
        ],
      },
      exportedAt,
    );
    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(parsed.version).toBe(1);
    expect(parsed.exportedAt).toBe("2026-12-17T03:00:00.000Z");
    expect(Object.keys(parsed)).toEqual(["exportedAt", "transactions", "user", "version"]);
    expect(json).toContain('"occurredAt": "2026-12-01T12:00:00.000Z"');
  });

  it("remove segredos em qualquer profundidade", () => {
    const json = serializeBackup(
      { id: "u1", passwordHash: "hash-secreto" },
      {
        invoices: [{ id: "i1", rawContent: "documento bruto", parsedData: { x: 1 } }],
        configs: [{ accessToken: "tok", nested: { sessionToken: "sess", ok: true } }],
      },
      exportedAt,
    );
    expect(json).not.toContain("hash-secreto");
    expect(json).not.toContain("documento bruto");
    expect(json).not.toContain("parsedData");
    expect(json).not.toContain("accessToken");
    expect(json).not.toContain("sessionToken");
    expect(json).toContain('"ok": true');
  });

  it("serializa Decimal-like como string decimal", () => {
    class FakeDecimal {
      constructor(private value: string) {}
      toFixed() {
        return this.value;
      }
      toString() {
        return this.value;
      }
    }
    expect(sanitizeForBackup({ amount: new FakeDecimal("1234.56") })).toEqual({
      amount: "1234.56",
    });
  });
});

describe("transactionsToCsv", () => {
  it("cabeçalho fixo, escape RFC 4180 e null vazio", () => {
    const csv = transactionsToCsv([
      {
        id: "t1",
        occurredAt: new Date("2026-12-01T12:00:00Z"),
        rawDescription: 'Mercado, "central"\nlinha2',
        normalizedDescription: "Mercado",
        amount: "49.90",
        kind: "CHARGE",
        status: "POSTED",
        section: "PESSOAL",
        motor: "MANUAL",
        notes: null,
      },
    ]);
    const [header, row] = csv.split("\n");
    expect(header.startsWith("id,occurredAt,rawDescription,")).toBe(true);
    expect(csv).toContain('"Mercado, ""central""\nlinha2"');
    expect(row).toContain("2026-12-01T12:00:00.000Z");
    expect(csv.endsWith("\n")).toBe(true);
  });

  it("sem transações gera só o cabeçalho", () => {
    expect(transactionsToCsv([]).trim().split(",")).toContain("amount");
  });
});

describe("backupFileName", () => {
  it("nome com data do export", () => {
    expect(backupFileName("json", exportedAt)).toBe("finance-hub-backup-2026-12-17.json");
    expect(backupFileName("csv", exportedAt)).toBe("finance-hub-transacoes-2026-12-17.csv");
  });
});
