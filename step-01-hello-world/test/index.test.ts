import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

// Sends one tools/call request to /mcp and returns the text of the answer.
async function greet(name: string, id: number): Promise<string> {
	const response = await exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers: {
			host: "localhost",
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id,
			method: "tools/call",
			params: { name: "greet", arguments: { name } },
		}),
	});

	const body = await response.text();
	expect(response.status).toBe(200);

	const line = body.split("\n").find((l) => l.startsWith("data: "));
	const reply = JSON.parse(line ? line.slice("data: ".length) : body);
	expect(reply.id).toBe(id);
	return reply.result.content[0].text;
}

it("gives each of 20 concurrent greet calls its own name", async () => {
	const names = Array.from({ length: 20 }, (_, i) => `Customer-${i + 1}`);

	const answers = await Promise.all(names.map((name, i) => greet(name, i + 1)));

	answers.forEach((answer, i) => {
		expect(answer).toContain(`${names[i]}!`);
	});
});
