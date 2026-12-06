const token = process.env.GITHUB_TOKEN;
const repository = "mecgrecruitment/mecg-website";
const deployment = "8a79379abab6fdac10063b4711d6d79a40e721ea";
const reviewed = "e196b776abcceaf3f574abe29471a8dd0cdf2938";
if (!token || process.env.GITHUB_REPOSITORY !== repository) throw new Error("Unexpected release runner context.");

async function api(path, options = {}) {
  const response = await fetch(`https://api.github.com/repos/${repository}/${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error(`GitHub ${options.method ?? "GET"} ${path} returned HTTP ${response.status}`);
  return response.json();
}

const status = await api(`commits/${deployment}/status`);
if (!status.statuses.some(({ context, state }) => context === "Vercel" && state === "success")) {
  throw new Error("The prerequisite engagement deployment is not ready.");
}
const pr = await api("pulls/19");
if (pr.state !== "open" || pr.head.sha !== reviewed || pr.head.repo.full_name !== repository ||
    !["feature/engagement-tracker", "main"].includes(pr.base.ref)) {
  throw new Error("PR #19 changed since the reviewed rollout was prepared.");
}
if (pr.base.ref === "main") process.exit(0);
const updated = await api("pulls/19", { method: "PATCH", body: JSON.stringify({ base: "main" }) });
if (updated.base.ref !== "main") throw new Error("GitHub did not record the requested base.");
console.log("PR #19 now targets main.");
