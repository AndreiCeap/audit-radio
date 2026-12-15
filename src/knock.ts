// Makes something worth hearing: a real agent with a 10-second policy reads a secret, the policy
// expires, and the agent keeps trying. (Deleting the policy would kill its token at once: a 401, and no audit event.)
// Creates its own vault and agent, and deletes both at the end. About 30 API calls.
import { createClient } from "@1claw/sdk";
import { setTimeout } from "node:timers/promises";
import { client, main, must } from "./lib.ts";

const PATH = "demo/api-key";

async function run(): Promise<number> {
  const c = client("ONECLAW_API_KEY");
  const vault = must(await c.vault.create({ name: "audit-radio-demo" }), "create vault");
  let agentId: string | undefined;
  try {
    must(await c.secrets.set(vault.id, PATH, "not-a-real-key", { type: "api_key" }), "store secret");
    const made = must(await c.agents.create({ name: "knock-knock", token_ttl_seconds: 300, vault_ids: [vault.id], skip_default_policy: true }), "create agent");
    agentId = made.agent.id;
    const expires = Date.now() + 10_000;
    must(await c.access.grantAgent(vault.id, agentId, ["read"], { secretPathPattern: "demo/**", expires_at: new Date(expires).toISOString() }), "grant policy");
    const agent = createClient({ baseUrl: process.env.ONECLAW_BASE_URL ?? "https://api.1claw.co", apiKey: made.api_key });
    for (let i = 0; i < 4; i++) must(await agent.secrets.get(vault.id, PATH), "read");
    console.log("4 reads: 200. Its access expires now, but the agent does not take the hint.");
    await setTimeout(expires + 2_000 - Date.now());
    let denied = 0;
    for (let i = 0; i < 12; i++) if ((await agent.secrets.get(vault.id, PATH)).meta?.status === 403) denied++;
    console.log(`12 more reads: ${denied} x 403. Now run: npm run radio`);
    return denied === 12 ? 0 : 1;
  } finally {
    if (agentId) must(await c.agents.delete(agentId), "delete agent");
    must(await c.vault.delete(vault.id), "delete vault");
  }
}

main(import.meta.url, run);
