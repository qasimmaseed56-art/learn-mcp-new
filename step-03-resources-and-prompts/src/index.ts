import { env } from "cloudflare:workers";
import { McpServer, ResourceNotFoundError, ResourceTemplate } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

// What a note is about. A tag is optional.
const tagSchema = z.enum(["order", "payment", "delivery", "other"]);

// One note, as it is saved in KV.
const noteSchema = z.object({
	id: z.string(),
	customer: z.string(),
	text: z.string(),
	tag: tagSchema.optional(),
	createdAt: z.string(),
});
type Note = z.infer<typeof noteSchema>;

// Every tool that works on one note asks for its id in the same way.
const noteId = z
	.uuid("This is not a note id. Use list_notes to find the right id.")
	.describe("The note's id, as shown by list_notes");

const keyOf = (id: string) => `note:${id}`;

const uriOf = (id: string) => `note://${id}`;

async function readAllNotes(): Promise<Note[]> {
	const { keys } = await env.NOTES.list({ prefix: keyOf(""), limit: 50 });
	const saved = await Promise.all(keys.map((key) => env.NOTES.get<Note>(key.name, "json")));
	return saved.filter((note) => note !== null);
}

const oneLine = (note: Note) =>
	`${note.customer}: ${note.text}${note.tag ? ` [${note.tag}]` : ""} (id ${note.id})`;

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
	const server = new McpServer({ name: "learn-mcp-step-03", version: "1.0.0" });

	server.registerTool(
		"create_note",
		{
			title: "Create note",
			description:
				"Save a new note about a customer. Use it when the user wants to write down, save or remember something about a customer.",
			inputSchema: z.object({
				customer: z.string().trim().min(1).max(80).describe("The customer's name, for example Ali"),
				text: z.string().trim().min(1).max(1000).describe("What to remember about the customer"),
				tag: tagSchema.optional().describe("What the note is about, if it is clear"),
			}),
			outputSchema: z.object({ note: noteSchema }),
			annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
		},
		async ({ customer, text, tag }) => {
			const note: Note = {
				id: crypto.randomUUID(),
				customer,
				text,
				tag,
				createdAt: new Date().toISOString(),
			};
			// Saved in KV, not in the Worker's memory, so it is still there on the next call.
			await env.NOTES.put(keyOf(note.id), JSON.stringify(note));
			handler.notify.resourcesChanged();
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
			const notes = await readAllNotes();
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
			handler.notify.resourcesChanged();
			return {
				content: [{ type: "text", text: `Deleted the note for ${note.customer}: ${note.text}` }],
				structuredContent: { deleted: note },
			};
		},
	);

	// Each note is also a resource, which the user or the app can attach to a chat.
	server.registerResource(
		"note",
		new ResourceTemplate(uriOf("{id}"), {
			list: async () => ({
				resources: (await readAllNotes()).map((note) => ({
					uri: uriOf(note.id),
					name: `${note.customer}: ${note.text.slice(0, 40)}`,
					mimeType: "text/plain",
				})),
			}),
		}),
		{ title: "Customer note", description: "One saved note about a customer", mimeType: "text/plain" },
		async (uri, { id }) => {
			const note = await env.NOTES.get<Note>(keyOf(String(id)), "json");
			if (!note) throw new ResourceNotFoundError(uri.href);
			return { contents: [{ uri: uri.href, mimeType: "text/plain", text: `${note.customer}: ${note.text}` }] };
		},
	);

	// A ready-made request that the user picks, to start a summary of the notes.
	server.registerPrompt(
		"summarize_notes",
		{
			title: "Summarize notes",
			description: "Get a short summary of the customer notes, for all notes or for one tag.",
			argsSchema: z.object({
				tag: tagSchema.optional().describe("Only notes with this tag: order, payment, delivery or other"),
			}),
		},
		({ tag }) => ({
			messages: [
				{
					role: "user",
					content: {
						type: "text",
						text: [
							"Read my customer notes with list_notes, or from the note resources I attached.",
							tag ? `Use only the notes with the tag "${tag}".` : "Use all of them.",
							"Give me a short summary: one line for each customer, and what I have to do next.",
							"Use only what the notes say. If there are no notes, tell me so.",
						].join(" "),
					},
				},
			],
		}),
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
