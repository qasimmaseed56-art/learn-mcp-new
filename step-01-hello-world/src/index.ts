import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

// The factory: builds a fresh MCP server for every request.
function createServer() {
	const server = new McpServer({ name: "learn-mcp-step-01", version: "1.0.0" });

	server.registerTool(
		"greet",
		{
			description: "Greet a person by name. Use it when the user wants to say hello to someone.",
			inputSchema: z.object({
				name: z.string().min(1).describe("The name of the person to greet"),
			}),
		},
		async ({ name }) => ({
			content: [{ type: "text", text: `Assalam o alaikum, ${name}! Welcome to my first MCP server.` }],
		}),
	);

	server.registerTool(
		"get_time",
		{
			description: "Tells the current time in a city. Use it when someone asks what time it is.",
			inputSchema: z.object({
				timezone: z
					.string()
					.optional()
					.describe("IANA time zone, for example Asia/Karachi. Defaults to UTC."),
			}),
		},
		async ({ timezone = "UTC" }) => {
			try {
				const time = new Date().toLocaleString("en-GB", {
					timeZone: timezone,
					dateStyle: "full",
					timeStyle: "short",
				});
				return { content: [{ type: "text", text: `${time} (${timezone})` }] };
			} catch {
				return {
					content: [{ type: "text", text: `Unknown time zone: ${timezone}. Try one like Asia/Karachi.` }],
					isError: true,
				};
			}
		},
	);

	return server;
}

// Created once, when the Worker starts. It serves the server at /mcp.
const handler = createMcpHandler(createServer);

export default {
	fetch(request, env, ctx) {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler;
