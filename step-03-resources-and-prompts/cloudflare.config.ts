import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-03",
		compatibilityDate: "2026-12-31",
		entrypoint,
		env: {
			// The notes database: a Workers KV namespace that every copy of the Worker can read.
			NOTES: bindings.kv({ id: "881009740d384e958ffb345b7214ce64" }),
		},
	},
});
