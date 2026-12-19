const first = (...values) => values.map(value => value?.trim()).find(Boolean);
export const MECG_STAGING_PROJECT_REF = "pvyrzwxivtngguvopuiz";
const stagingDatabase = `https://${MECG_STAGING_PROJECT_REF}.supabase.co`;
const placeholder = value => /(?:^your-|placeholder|ci\.invalid|your-project-ref|your-instance)/iu.test(value);

function deployedRuntimeIssues(env) {
  const issues = [];
  for (const name of ["CLERK_WEBHOOK_SIGNING_SECRET", "RESEND_API_KEY", "RESEND_FROM_EMAIL", "CONTACT_TO_EMAIL", "CRON_SECRET"]) {
    const value = env[name]?.trim();
    if (!value || placeholder(value)) issues.push(`${name}: missing or placeholder configuration`);
  }
  for (const name of ["E2E_LOCAL_HTTP", "PLAYWRIGHT_APPLICATION_HARNESS"]) {
    if (env[name] === "1") issues.push(`${name}: must not be enabled in a hosted deployment`);
  }
  return issues;
}

/** Configuration checks only. This never reads account data or calls a provider. */
export function releaseConfigurationIssues(env, { production = true } = {}) {
  const issues = [];
  const required = (name, value = env[name]) => {
    const text = value?.trim();
    if (!text || placeholder(text)) issues.push(`${name}: missing or placeholder configuration`);
    return text;
  };
  const databaseUrl = required("NEXT_PUBLIC_MECG_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL", first(env.NEXT_PUBLIC_MECG_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_URL));
  required("NEXT_PUBLIC_MECG_SUPABASE_ANON_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY", first(env.NEXT_PUBLIC_MECG_SUPABASE_ANON_KEY, env.NEXT_PUBLIC_SUPABASE_ANON_KEY));
  required("MECG_SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SERVICE_ROLE_KEY", first(env.MECG_SUPABASE_SERVICE_ROLE_KEY, env.SUPABASE_SERVICE_ROLE_KEY));
  const publishable = required("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  const secret = required("CLERK_SECRET_KEY");
  const issuer = required("CLERK_ISSUER");

  for (const [name, value] of [["Supabase URL", databaseUrl], ["CLERK_ISSUER", issuer]]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) issues.push(`${name}: use a clean HTTPS provider URL`);
      if (production && name === "Supabase URL" && url.hostname !== "chrxtsohxazngabdcpzb.supabase.co") issues.push("Supabase URL: production must target the MECG Recruitment project");
    } catch { issues.push(`${name}: invalid URL`); }
  }
  if (production && publishable && !publishable.startsWith("pk_live_")) issues.push("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: production requires a live Clerk key");
  if (production && secret && !secret.startsWith("sk_live_")) issues.push("CLERK_SECRET_KEY: production requires a live Clerk key");
  return [...issues, ...deployedRuntimeIssues(env)];
}

export function stagingDeploymentConfigurationIssues(env) {
  return [...stagingClerkConfigurationIssues(env), ...deployedRuntimeIssues(env)];
}

function developmentClerkOrigin(publishable) {
  if (!publishable?.startsWith("pk_test_") || placeholder(publishable)) return null;
  try {
    // Clerk publishes its Frontend API hostname in the public key.
    const hostname = atob(publishable.slice("pk_test_".length)).match(/^([a-z0-9.-]+)\$$/u)?.[1];
    return hostname ? `https://${hostname}` : null;
  } catch {
    return null;
  }
}

/** Preflight for browser tests that can create test accounts and application profiles. */
export function stagingClerkConfigurationIssues(env) {
  const issues = [];
  const databaseUrl = first(env.NEXT_PUBLIC_MECG_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_URL);
  const databaseKey = first(env.NEXT_PUBLIC_MECG_SUPABASE_ANON_KEY, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (databaseUrl !== stagingDatabase && databaseUrl !== stagingDatabase + "/") {
    issues.push("Supabase URL: authenticated Clerk tests require the dedicated MECG staging project");
  }
  if (!databaseKey || placeholder(databaseKey)) {
    issues.push("Supabase anon key: staging configuration is missing or a placeholder");
  }

  const serviceKey = first(env.MECG_SUPABASE_SERVICE_ROLE_KEY, env.SUPABASE_SERVICE_ROLE_KEY);
  if (!serviceKey || placeholder(serviceKey)) {
    issues.push("Supabase service key: staging identity provisioning requires a server credential");
  } else if (serviceKey === databaseKey) {
    issues.push("Supabase service key: staging requires a server credential distinct from the anon key");
  }

  const { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: publishable, CLERK_SECRET_KEY: secret, CLERK_ISSUER: issuer } = env;
  const clerkOrigin = developmentClerkOrigin(publishable);
  if (!clerkOrigin) {
    issues.push("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: authenticated Clerk tests require a valid development key");
  }
  if (!secret?.startsWith("sk_test_") || placeholder(secret)) {
    issues.push("CLERK_SECRET_KEY: authenticated Clerk tests require a development key");
  }
  if (env.CLERK_PUBLISHABLE_KEY !== undefined && env.CLERK_PUBLISHABLE_KEY !== publishable) {
    issues.push("CLERK_PUBLISHABLE_KEY: must match NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY when supplied");
  }
  const issuerUrl = URL.parse(issuer?.trim() ?? "");
  if (!issuerUrl || issuerUrl.protocol !== "https:" || issuerUrl.pathname !== "/" || issuerUrl.username ||
    issuerUrl.password || issuerUrl.search || issuerUrl.hash || placeholder(issuer)) {
    issues.push("CLERK_ISSUER: use a clean HTTPS development issuer URL");
  } else if (clerkOrigin && issuerUrl.origin !== clerkOrigin) {
    issues.push("CLERK_ISSUER: use the Clerk instance identified by NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  }
  return issues;
}
