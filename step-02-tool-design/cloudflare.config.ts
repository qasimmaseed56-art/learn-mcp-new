import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-02",
		compatibilityDate: "2026-12-30",
		entrypoint,
		env: {
			// The diary: a Workers KV namespace that every copy of the Worker can read.
			NOTES: bindings.kv({ id: "367996b5fbe843f082d466efcb18e231" }),
		},
	},
});
