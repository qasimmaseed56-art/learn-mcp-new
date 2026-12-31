import { env } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

// One note in the diary.
const noteSchema = z.object({
	id: z.string(),
	customer: z.string(),
	text: z.string(),
	createdAt: z.string(),
});
type Note = z.infer<typeof noteSchema>;

// Every tool that works on one note asks for its id in the same way.
const noteId = z
	.uuid("This is not a note id. Use list_notes to find the right id.")
	.describe("The note's id, as shown by list_notes");

const keyOf = (id: string) => `note:${id}`;

const oneLine = (note: Note) => `${note.customer}: ${note.text} (id ${note.id})`;

// An error that tells the model what to do next.
function noteNotFound(id: string) {
	return {
		isError: true,
		content: [
			{
				type: "text" as const,
				text: `There is no note with the id ${id}. Use list_notes to see the saved notes and their ids.`,
			},
		],
	};
}

// The factory: builds a fresh MCP server for every request.
function createServer() {
	const server = new McpServer({ name: "learn-mcp-step-02", version: "1.0.0" });

	server.registerTool(
		"create_note",
		{
			title: "Create note",
			description:
				"Save a new note about a customer. Use it when the user wants to write down, save or remember something about a customer.",
			inputSchema: z.object({
				customer: z.string().trim().min(1).max(80).describe("The customer's name, for example Ali"),
				text: z.string().trim().min(1).max(1000).describe("What to remember about the customer"),
			}),
			outputSchema: z.object({ note: noteSchema }),
			annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
		},
		async ({ customer, text }) => {
			const note: Note = {
				id: crypto.randomUUID(),
				customer,
				text,
				createdAt: new Date().toISOString(),
			};
			// Saved in KV, not in the Worker's memory, so it is still there on the next call.
			await env.NOTES.put(keyOf(note.id), JSON.stringify(note));
			return {
				content: [{ type: "text", text: `Saved a note for ${customer}. Its id is ${note.id}.` }],
				structuredContent: { note },
			};
		},
	);

	server.registerTool(
		"list_notes",
		{
			title: "List notes",
			description:
				"Show the saved notes about customers, with their ids. Use it when the user wants to see their notes, or to find a note's id. A new note can take up to a minute to appear.",
			inputSchema: z.object({}),
			outputSchema: z.object({ notes: z.array(noteSchema) }),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async () => {
			const { keys } = await env.NOTES.list({ prefix: keyOf(""), limit: 50 });
			const saved = await Promise.all(keys.map((key) => env.NOTES.get<Note>(key.name, "json")));
			const notes = saved.filter((note) => note !== null);
			const text =
				notes.length === 0
					? "There are no notes yet. A note saved in the last minute may not show here yet."
					: notes.map((note) => `- ${oneLine(note)}`).join("\n");
			return { content: [{ type: "text", text }], structuredContent: { notes } };
		},
	);

	server.registerTool(
		"get_note",
		{
			title: "Get note",
			description:
				"Open one saved note by its id. Use it when the user asks about one particular note. To see all notes, use list_notes.",
			inputSchema: z.object({ id: noteId }),
			outputSchema: z.object({ note: noteSchema }),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ id }) => {
			const note = await env.NOTES.get<Note>(keyOf(id), "json");
			if (!note) return noteNotFound(id);
			return {
				content: [{ type: "text", text: `${oneLine(note)}, saved ${note.createdAt}` }],
				structuredContent: { note },
			};
		},
	);

	server.registerTool(
		"delete_note",
		{
			title: "Delete note",
			description:
				"Delete one saved note by its id, for good. Use it only when the user asks to remove or delete a note.",
			inputSchema: z.object({ id: noteId }),
			outputSchema: z.object({ deleted: noteSchema }),
			annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
		},
		async ({ id }) => {
			const note = await env.NOTES.get<Note>(keyOf(id), "json");
			if (!note) return noteNotFound(id);
			await env.NOTES.delete(keyOf(id));
			return {
				content: [{ type: "text", text: `Deleted the note for ${note.customer}: ${note.text}` }],
				structuredContent: { deleted: note },
			};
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
