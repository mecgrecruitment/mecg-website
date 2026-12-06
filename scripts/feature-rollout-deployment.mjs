import { setTimeout } from "node:timers/promises";

const repository = "mecgrecruitment/mecg-website";
const commit = process.argv[2];
const token = process.env.GITHUB_TOKEN;
if (!commit || !/^[a-f0-9]{40}$/.test(commit) || !token || process.env.GITHUB_REPOSITORY !== repository) {
  throw new Error("Expected the verified close-out merge commit and release runner.");
}
for (let attempt = 0; attempt < 32; attempt++) {
  const response = await fetch(`https://api.github.com/repos/${repository}/commits/${commit}/status`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  if (!response.ok) throw new Error(`Deployment status returned HTTP ${response.status}.`);
  const { statuses } = await response.json();
  const deployment = statuses.find(({ context }) => context === "Vercel");
  if (deployment?.state === "success") {
    console.log("Close-out production deployment verified.", commit);
    process.exit(0);
  }
  if (["failure", "error"].includes(deployment?.state)) throw new Error("The close-out production deployment failed.");
  await setTimeout(10_000);
}
throw new Error("Close-out production deployment is still pending.");
