import { env } from "cloudflare:workers";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// A deliberately bad version of create_note, for comparison.md. The server never registers it.
export function registerBadTool(server: McpServer) {
	server.registerTool(
		"do_it",
		{
			inputSchema: z.object({ data: z.any() }),
		},
		async ({ data }) => {
			await env.NOTES.put(`note:${crypto.randomUUID()}`, JSON.stringify(data));
			return { content: [{ type: "text", text: "ok" }] };
		},
	);
}
