import { defineConfig, devices } from "@playwright/test";

// Testes ponta a ponta: Postgres local + auth falso (e2e/support/fake-auth.mjs)
// + o app de verdade (next start). Antes: `npm run build` com o env de E2E.
// Veja e2e/README.md.
const PORT = 3100;
const AUTH_PORT = 54321;
const env = {
  DATABASE_URL:
    process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@127.0.0.1:5432/resenha_e2e",
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${AUTH_PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "e2e-anon",
  SUPABASE_SERVICE_ROLE_KEY: "e2e-service",
  NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${PORT}`,
  SECRETS_KEY: "e2e-chave-de-teste-com-mais-de-32-caracteres",
};
// O app e o auth falso leem daqui; o globalSetup também.
Object.assign(process.env, env);

export default defineConfig({
  testDir: "e2e",
  // Um fluxo só, com 10 jogadores mexendo no mesmo banco: em série.
  workers: 1,
  fullyParallel: false,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  globalSetup: "./e2e/support/global-setup.ts",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node e2e/support/fake-auth.mjs",
      url: `http://127.0.0.1:${AUTH_PORT}/health`,
      env,
      reuseExistingServer: false,
    },
    {
      command: `npx next start -p ${PORT} -H 127.0.0.1`,
      url: `http://127.0.0.1:${PORT}/login`,
      env,
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
});
