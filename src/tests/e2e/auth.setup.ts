import { test as setup, expect } from "@playwright/test";
import path from "path";
import fs from "fs";

const authFile = path.join(__dirname, "../../../playwright/.auth/user.json");

// Credenciais vêm do ambiente — nunca hardcoded.
// No CI são fictícias (seed de prisma/seed.ts com ADMIN_PASSWORD de CI);
// localmente, exporte E2E_PASSWORD com a senha do seu banco de dev.
const email = process.env.E2E_EMAIL ?? "rafael@financehub.local";
const password = process.env.E2E_PASSWORD;

setup("authenticate", async ({ page }) => {
  if (!password) {
    throw new Error(
      "E2E_PASSWORD não definida: exporte a senha do usuário de teste " +
        "(no CI ela é fictícia e vem do workflow; ver docs/testes-ci.md).",
    );
  }

  const dir = path.dirname(authFile);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  await page.goto("/login");

  // Perfil rápido preenche o e-mail (a senha nunca é preenchida pela UI).
  await page.getByRole("button", { name: /Rafael Feltrim/ }).click();
  await expect(page.locator('input[type="email"]')).toHaveValue(email);

  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');

  await expect(page.locator("main h1").first()).toContainText("Visão Geral", {
    timeout: 15000,
  });

  await page.context().storageState({ path: authFile });
});
