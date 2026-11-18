#!/usr/bin/env bash
set -euo pipefail
export NEXT_PUBLIC_SUPABASE_URL=https://ci.invalid
export NEXT_PUBLIC_SUPABASE_ANON_KEY=ci-placeholder
export E2E_LOCAL_HTTP=1
npm run build
CI=1 PLAYWRIGHT_PORT=3101 npx playwright test tests/e2e/public-smoke.spec.ts tests/e2e/public-journeys.spec.ts tests/e2e/contact-reliability.spec.ts tests/e2e/client-profile.spec.ts tests/e2e/public-cohesion.spec.ts --workers=2
