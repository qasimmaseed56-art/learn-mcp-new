import { exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { setUp, signIn } from "./sign-in.ts";

// One signed-in person uses every tool in this file.
let token: string;
beforeAll(async () => {
	await setUp();
	({ token } = await signIn("Hina"));
});

// Sends one request to /mcp and returns the result.
async function send(method: string, params: Record<string, unknown>) {
	const response = await exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers: {
			host: "localhost",
			authorization: `Bearer ${token}`,
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
	});
	expect(response.status).toBe(200);

	const body = await response.text();
	const line = body.split("\n").find((l) => l.startsWith("data: "));
	return JSON.parse(line ? line.slice("data: ".length) : body).result;
}

const callTool = (name: string, args: Record<string, unknown>) =>
	send("tools/call", { name, arguments: args });

it("saves, lists, opens and deletes a note", async () => {
	const saved = await callTool("create_note", { customer: "Ali", text: "Wants a price list by Friday" });
	const { note } = saved.structuredContent;

	const list = await callTool("list_notes", {});
	expect(list.structuredContent.notes).toContainEqual(note);

	const opened = await callTool("get_note", { id: note.id });
	expect(opened.structuredContent.note).toEqual(note);

	const deleted = await callTool("delete_note", { id: note.id });
	expect(deleted.structuredContent.deleted).toEqual(note);

	const after = await callTool("list_notes", {});
	expect(after.structuredContent.notes).not.toContainEqual(note);
});

it.each(["get_note", "delete_note"])("%s says what to do when the note is not there", async (tool) => {
	const answer = await callTool(tool, { id: crypto.randomUUID() });
	expect(answer.isError).toBe(true);
	expect(answer.content[0].text).toContain("list_notes");
});

it("refuses bad input with a clear message", async () => {
	const noCustomer = await callTool("create_note", { text: "No customer" });
	expect(noCustomer.isError).toBe(true);
	expect(noCustomer.content[0].text).toContain("customer");

	const badId = await callTool("get_note", { id: "Ali" });
	expect(badId.isError).toBe(true);
	expect(badId.content[0].text).toContain("list_notes");
});

it("marks the reading tools as safe and delete_note as destructive", async () => {
	const { tools } = await send("tools/list", {});
	const hints = Object.fromEntries(
		tools.map((tool: { name: string; annotations: object }) => [tool.name, tool.annotations]),
	);
	expect(hints.list_notes.readOnlyHint).toBe(true);
	expect(hints.get_note.readOnlyHint).toBe(true);
	expect(hints.delete_note.destructiveHint).toBe(true);
});

it("offers each note as a resource that can be read", async () => {
	const saved = await callTool("create_note", { customer: "Sana", text: "Wants 3 taps" });
	const uri = `note://${saved.structuredContent.note.id}`;

	const { resources } = await send("resources/list", {});
	expect(resources.map((resource: { uri: string }) => resource.uri)).toContain(uri);

	const { contents } = await send("resources/read", { uri });
	expect(contents[0].text).toBe("Sana: Wants 3 taps");
});

it("offers the summarize_notes prompt, for all notes or for one tag", async () => {
	const { prompts } = await send("prompts/list", {});
	expect(prompts.map((prompt: { name: string }) => prompt.name)).toEqual(["summarize_notes"]);

	const all = await send("prompts/get", { name: "summarize_notes", arguments: {} });
	expect(all.messages[0].content.text).toContain("Use all of them");

	const orders = await send("prompts/get", { name: "summarize_notes", arguments: { tag: "order" } });
	expect(orders.messages[0].content.text).toContain('the tag "order"');
});

it("keeps a note's tag", async () => {
	const saved = await callTool("create_note", { customer: "Bilal", text: "10 pipes", tag: "order" });
	expect(saved.structuredContent.note.tag).toBe("order");
	expect((await callTool("list_notes", {})).content[0].text).toContain("[order]");
});
