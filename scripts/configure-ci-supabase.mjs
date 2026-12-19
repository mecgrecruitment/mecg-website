import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";

const path = "supabase/config.toml";
const config = readFileSync(path, "utf8");
const clerk = /^(\[auth\.third_party\.clerk\]\nenabled = )(?:true|false)$/m;
const database = /^\[db\]\n(?:(?!^\[)[\s\S])*/m;
if (!clerk.test(config) || !database.test(config)) {
  throw new Error("The Supabase config is missing its database or Clerk provider settings");
}

const dbListener = createServer();
const shadowListener = createServer();
try {
  // Hold both ports until the config is written so they cannot be the same.
  dbListener.listen(0, "0.0.0.0");
  shadowListener.listen(0, "0.0.0.0");
  await Promise.all([once(dbListener, "listening"), once(shadowListener, "listening")]);
  const port = dbListener.address().port;
  const shadowPort = shadowListener.address().port;
  const configured = config.replace(clerk, "$1false").replace(database, (section) =>
    section.replace(/^(?:port|shadow_port)\s*=.*\n/gm, "")
      .replace("[db]\n", `[db]\nport = ${port}\nshadow_port = ${shadowPort}\n`));
  writeFileSync(path, configured);
  console.log(`Configured isolated Supabase database port ${port} and shadow port ${shadowPort}.`);
} finally {
  dbListener.close();
  shadowListener.close();
}
