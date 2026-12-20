import { test, expect } from "@playwright/test";

// ===================================================
// Smoke hermético do CI (npm run test:e2e:smoke).
// Roda contra Postgres efêmero + seed fictício
// (prisma/seed.ts: 6 fontes, 23 categorias, usuário
// rafael@financehub.local com senha de CI). Sem dados
// reais, sem mutações: só navegação e leitura.
// Os demais specs de src/tests/e2e dependem de dados/
// fluxos reais e ficam fora do CI (docs/testes-ci.md).
// ===================================================

test.describe("Smoke CI — telas principais com seed fictício", () => {
  test("Home carrega Visão Geral e o card Caixinhas", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBeLessThan(500);

    await expect(page.locator("main h1").first()).toContainText("Visão Geral", {
      timeout: 15000,
    });
    await page.getByText(/Gr.*ficos, motores e hist.*rico/).click();
    await expect(
      page.getByRole("heading", { name: "Caixinhas", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("A server error occurred")).not.toBeVisible();
  });

  test("Fontes lista as contas do seed", async ({ page }) => {
    await page.goto("/fontes");

    await expect(page.locator("main h1").first()).toContainText("Contas");
    // Nomes vindos do seed fictício (prisma/seed.ts).
    await expect(page.locator("main").getByText("Santander", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator("main").getByText("Mercado Pago", { exact: true })).toBeVisible();
    await expect(page.getByText("Nenhuma conta encontrada.")).not.toBeVisible();
  });

  test("Categorias lista as categorias do seed", async ({ page }) => {
    await page.goto("/categorias");

    await expect(page.locator("main h1").first()).toContainText(
      "Gestão de Categorias",
    );
    await expect(page.locator("main").getByText("Alimentação").first()).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator("main").getByText("Aluguel").first()).toBeVisible();
  });

  test("Gestão de Caixinhas abre sem erro", async ({ page }) => {
    const response = await page.goto("/gestao/caixinhas");
    expect(response?.status()).toBeLessThan(500);

    await expect(page.locator("main h1").first()).toContainText(
      "Gestão de Caixinhas",
      { timeout: 15000 },
    );
  });

  test("Casa abre sem erro (sem household no seed, oferece criar)", async ({ page }) => {
    const response = await page.goto("/casa");
    expect(response?.status()).toBeLessThan(500);
    await expect(page.locator("main h1").first()).toContainText("Casa", {
      timeout: 15000,
    });
    await expect(page.getByText("A server error occurred")).not.toBeVisible();
  });
});
