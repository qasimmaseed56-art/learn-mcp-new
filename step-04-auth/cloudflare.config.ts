import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => ({
	worker: {
		name: "learn-mcp-step-04",
		compatibilityDate: "2026-12-31",
		entrypoint,
		env: {
			// The notes database: a Workers KV namespace that every copy of the Worker can read.
			NOTES: bindings.kv({ id: "e706e23403744ad1a7c8fbd1b0055eb7" }),
			// The sign-in database: users, sessions, companies and tokens.
			AUTH_DB: bindings.d1({ id: "f813d475-27d0-49f0-97c9-d771a7680d8f", name: "learn-mcp-step-04-auth" }),
			// The server's own address: this computer during `npm run dev`, the public one online.
			BETTER_AUTH_URL: bindings.text<string>(
				mode === "development" ? "http://localhost:5173" : "https://learn-mcp-step-04.hikmat-mcp.workers.dev",
			),
			// Protects the sessions and the signing keys. Its value is never in the code.
			BETTER_AUTH_SECRET: bindings.secret(),
		},
	},
}));
