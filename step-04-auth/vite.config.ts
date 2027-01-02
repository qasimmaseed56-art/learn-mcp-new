import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [cloudflare()],
	// The sign-in links hold this port, so stop if it is taken instead of picking another one.
	server: { port: 5173, strictPort: true },
});
