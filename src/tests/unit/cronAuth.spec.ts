import { describe, it, expect } from "vitest";
import { isAuthorizedCronRequest } from "../../lib/cronAuth";

describe("isAuthorizedCronRequest (fail-closed)", () => {
  it("aceita o Bearer correto", () => {
    expect(isAuthorizedCronRequest("Bearer segredo-teste", "segredo-teste")).toBe(true);
  });

  it("rejeita sem header, header errado e secret vazio", () => {
    expect(isAuthorizedCronRequest(null, "segredo-teste")).toBe(false);
    expect(isAuthorizedCronRequest("Bearer outro", "segredo-teste")).toBe(false);
    expect(isAuthorizedCronRequest("Bearer ", "")).toBe(false);
  });

  it("sem CRON_SECRET configurado, nada passa (nem 'Bearer undefined')", () => {
    expect(isAuthorizedCronRequest("Bearer undefined", undefined)).toBe(false);
    expect(isAuthorizedCronRequest(null, undefined)).toBe(false);
    expect(isAuthorizedCronRequest("Bearer qualquer", undefined)).toBe(false);
  });
});
