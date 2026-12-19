import assert from "node:assert/strict";
import test from "node:test";
import { releaseConfigurationIssues, stagingClerkConfigurationIssues, stagingDeploymentConfigurationIssues } from "./release-config.mjs";

// Deliberately synthetic strings; this pure check never contacts a service.
const configured = {
  NEXT_PUBLIC_MECG_SUPABASE_URL: "https://chrxtsohxazngabdcpzb.supabase.co",
  NEXT_PUBLIC_MECG_SUPABASE_ANON_KEY: "synthetic-public-value",
  MECG_SUPABASE_SERVICE_ROLE_KEY: "synthetic-server-value",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_synthetic-value",
  CLERK_SECRET_KEY: "sk_live_synthetic-value", CLERK_ISSUER: "https://clerk.mecgmichigan.com",
  CLERK_WEBHOOK_SIGNING_SECRET: "whsec_synthetic-value", RESEND_API_KEY: "re_synthetic-value",
  RESEND_FROM_EMAIL: "Recruitment <recruitment@mecgmichigan.com>", CONTACT_TO_EMAIL: "mecg-board@umich.edu", CRON_SECRET: "synthetic-cron-value",
};
test("release configuration distinguishes missing configuration without exposing supplied values", () => {
  const issues = releaseConfigurationIssues({ CLERK_SECRET_KEY: "sk_test_do-not-print-this-value" });
  assert.ok(issues.length > 0);
  assert.ok(!JSON.stringify(issues).includes("do-not-print-this-value"));
});
test("release configuration accepts the MECG-prefixed provider settings over unrelated defaults", () => {
  assert.deepEqual(releaseConfigurationIssues({ ...configured, NEXT_PUBLIC_SUPABASE_URL: "https://unrelated.supabase.co" }), []);
});
test("hosted builds reject both HTTP test mode and test harness exposure", () => {
  const issues = releaseConfigurationIssues({ ...configured, E2E_LOCAL_HTTP: "1", PLAYWRIGHT_APPLICATION_HARNESS: "1" });
  assert.equal(issues.length, 2);
});
test("production rejects an unrelated database and development Clerk keys while preview permits test providers", () => {
  const preview = { ...configured, NEXT_PUBLIC_MECG_SUPABASE_URL: "https://staging.supabase.co", NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_synthetic", CLERK_SECRET_KEY: "sk_test_synthetic" };
  assert.equal(releaseConfigurationIssues(preview).length, 3);
  assert.deepEqual(releaseConfigurationIssues(preview, { production: false }), []);
});
test("release provider URLs reject cleartext and embedded credentials", () => {
  assert.ok(releaseConfigurationIssues({ ...configured, CLERK_ISSUER: "http://clerk.mecgmichigan.com" }).some(issue => issue.includes("HTTPS")));
  assert.ok(releaseConfigurationIssues({ ...configured, CLERK_ISSUER: "https://user:pass@clerk.mecgmichigan.com" }).some(issue => issue.includes("HTTPS")));
});

const stagingClerkHost = "mecg-staging-synthetic.clerk.accounts.dev";
const developmentKey = host => `pk_test_${Buffer.from(`${host}$`).toString("base64")}`;
const staging = {
  NEXT_PUBLIC_SUPABASE_URL: "https://pvyrzwxivtngguvopuiz.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-staging-public-value",
  MECG_SUPABASE_SERVICE_ROLE_KEY: "synthetic-staging-server-value",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: developmentKey(stagingClerkHost),
  CLERK_SECRET_KEY: "sk_test_synthetic-private-value",
  CLERK_ISSUER: `https://${stagingClerkHost}`,
};

test("authenticated Clerk tests accept the dedicated staging configuration", () => {
  assert.deepEqual(stagingClerkConfigurationIssues(staging), []);
  assert.deepEqual(stagingClerkConfigurationIssues({
    ...staging,
    NEXT_PUBLIC_MECG_SUPABASE_URL: `${staging.NEXT_PUBLIC_SUPABASE_URL}/`,
    NEXT_PUBLIC_SUPABASE_URL: configured.NEXT_PUBLIC_MECG_SUPABASE_URL,
    CLERK_PUBLISHABLE_KEY: staging.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  }), []);
});

test("authenticated Clerk tests reject production through either database variable", () => {
  for (const variable of ["NEXT_PUBLIC_MECG_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]) {
    const issues = stagingClerkConfigurationIssues({ ...staging, [variable]: configured.NEXT_PUBLIC_MECG_SUPABASE_URL });
    assert.equal(issues.length, 1);
    assert.match(issues[0], /dedicated MECG staging project/u);
  }
});

test("authenticated Clerk tests reject alternate database origins and placeholder anon keys", () => {
  for (const suffix of [":443", "/rest/v1", "?key=do-not-print", ".example.net"]) {
    assert.match(stagingClerkConfigurationIssues({
      ...staging,
      NEXT_PUBLIC_SUPABASE_URL: staging.NEXT_PUBLIC_SUPABASE_URL + suffix,
    })[0], /dedicated MECG staging project/u);
  }
  assert.match(stagingClerkConfigurationIssues({ ...staging, NEXT_PUBLIC_MECG_SUPABASE_ANON_KEY: "ci-placeholder" })[0], /Supabase anon key/u);
});

test("authenticated Clerk tests reject mixed and live Clerk settings without exposing values", () => {
  const issues = stagingClerkConfigurationIssues({
    ...staging,
    CLERK_PUBLISHABLE_KEY: "pk_test_other-do-not-print",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: configured.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    CLERK_SECRET_KEY: configured.CLERK_SECRET_KEY,
    CLERK_ISSUER: "http://do-not-print.example.com",
  });
  assert.equal(issues.length, 4);
  assert.doesNotMatch(issues.join(" "), /synthetic-value|do-not-print/u);
});

test("Clerk test signup requires the same development instance as the server issuer", () => {
  const differentHost = "different-clerk-test.clerk.accounts.dev";
  const issues = stagingClerkConfigurationIssues({
    ...staging,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: developmentKey(differentHost),
  });
  assert.equal(issues.length, 1);
  assert.match(issues[0], /CLERK_ISSUER.*instance/u);
  assert.doesNotMatch(issues[0], new RegExp(differentHost));
  assert.deepEqual(stagingClerkConfigurationIssues({ ...staging, CLERK_ISSUER: `${staging.CLERK_ISSUER}/` }), []);
});

test("the Clerk preflight rejects malformed development keys and issuer paths", () => {
  for (const key of ["pk_test_invalid!!", `pk_test_${Buffer.from(stagingClerkHost).toString("base64")}`]) {
    assert.match(stagingClerkConfigurationIssues({ ...staging, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: key })[0], /valid development key/u);
  }
  assert.match(stagingClerkConfigurationIssues({ ...staging, CLERK_ISSUER: `${staging.CLERK_ISSUER}/path` })[0], /clean HTTPS development issuer URL/u);
});


test("staging fails closed without a server key for first-session provisioning", () => {
  for (const value of [undefined, "ci-placeholder", staging.NEXT_PUBLIC_SUPABASE_ANON_KEY]) {
    const issues = stagingClerkConfigurationIssues({ ...staging, MECG_SUPABASE_SERVICE_ROLE_KEY: value });
    assert.equal(issues.length, 1);
    assert.match(issues[0], /Supabase service key/u);
    assert.doesNotMatch(issues[0], /synthetic|placeholder/u);
  }
  assert.deepEqual(stagingClerkConfigurationIssues({
    ...staging, MECG_SUPABASE_SERVICE_ROLE_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: staging.MECG_SUPABASE_SERVICE_ROLE_KEY,
  }), []);
});

test("a deployed staging release also needs the webhook, mail, and drain settings", () => {
  const issues = stagingDeploymentConfigurationIssues(staging);
  assert.deepEqual(issues.map(issue => issue.split(":")[0]), [
    "CLERK_WEBHOOK_SIGNING_SECRET", "RESEND_API_KEY", "RESEND_FROM_EMAIL", "CONTACT_TO_EMAIL", "CRON_SECRET",
  ]);
  assert.deepEqual(stagingClerkConfigurationIssues(staging), []);
});

const stagingDeployment = {
  ...staging,
  CLERK_WEBHOOK_SIGNING_SECRET: "whsec_synthetic-staging-value",
  RESEND_API_KEY: "re_synthetic-staging-value",
  RESEND_FROM_EMAIL: "Synthetic Staging <sender@example.test>",
  CONTACT_TO_EMAIL: "recipient@example.test",
  CRON_SECRET: "synthetic-staging-drain-value",
};

test("deployment settings do not permit a production database or test flags in staging", () => {
  assert.deepEqual(stagingDeploymentConfigurationIssues(stagingDeployment), []);
  const issues = stagingDeploymentConfigurationIssues({
    ...stagingDeployment,
    NEXT_PUBLIC_MECG_SUPABASE_URL: configured.NEXT_PUBLIC_MECG_SUPABASE_URL,
    E2E_LOCAL_HTTP: "1",
    PLAYWRIGHT_APPLICATION_HARNESS: "1",
  });
  assert.equal(issues.length, 3);
  assert.match(issues[0], /dedicated MECG staging project/u);
  assert.match(issues[1], /E2E_LOCAL_HTTP/u);
  assert.match(issues[2], /PLAYWRIGHT_APPLICATION_HARNESS/u);
});
