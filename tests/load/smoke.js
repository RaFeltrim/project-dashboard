// Smoke de carga LOCAL com k6 — 1-2 VUs, só para detectar regressão
// grosseira de latência/erro. NÃO é teste de estresse.
//
// REGRA: nunca rodar contra produção/Vercel/Neon. O script recusa
// qualquer BASE_URL que não seja localhost/127.0.0.1.
//
// Uso (ver docs/limites-e-carga.md):
//   npm run dev            # em outro terminal, banco local/mock
//   k6 run tests/load/smoke.js
//   BASE_URL=http://localhost:3000 k6 run tests/load/smoke.js
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE_URL)) {
  throw new Error(
    `BASE_URL recusada (${BASE_URL}): este smoke só roda contra localhost. ` +
      "Nunca aponte para produção/Vercel/Neon.",
  );
}

export const options = {
  vus: 2,
  duration: "30s",
  thresholds: {
    http_req_failed: ["rate<0.05"],
    http_req_duration: ["p(95)<2000"],
  },
};

export default function () {
  // Página pública de login (render + assets do Next).
  const login = http.get(`${BASE_URL}/login`);
  check(login, { "login 200": (r) => r.status === 200 });

  // CSRF do NextAuth (rota leve, sem bcrypt/banco pesado).
  const csrf = http.get(`${BASE_URL}/api/auth/csrf`);
  check(csrf, { "csrf 200": (r) => r.status === 200 });

  // Rota protegida sem sessão deve redirecionar/bloquear, não 500.
  const home = http.get(`${BASE_URL}/`, { redirects: 0 });
  check(home, {
    "home sem sessão não é 500": (r) => r.status < 500,
  });

  sleep(1);
}
