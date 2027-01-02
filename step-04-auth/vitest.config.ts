import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [
		cloudflareTest(async () => ({
			config: true,
			miniflare: {
				bindings: {
					// Only for the tests: a local address, a made-up secret and the sign-in tables.
					BETTER_AUTH_URL: "http://localhost",
					BETTER_AUTH_SECRET: "test-only-secret-never-used-online-0123",
					TEST_MIGRATIONS: await readD1Migrations("./migrations"),
				},
			},
		})),
	],
});
