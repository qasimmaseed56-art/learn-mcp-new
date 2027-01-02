import { env } from "cloudflare:workers";
import { beforeAll, expect, it, vi } from "vitest";
import { createAuth } from "../src/auth.ts";
import { fetchClientMetadata, isTrustedClient } from "../src/client-metadata.ts";
import { isInsecure } from "../src/https.ts";
import { addMember, askForToken, browser, CLIENT_ID, setUp, signIn, startConnecting, visit } from "./sign-in.ts";

type Person = Awaited<ReturnType<typeof signIn>>;
let ali: Person;
let sana: Person;

beforeAll(async () => {
	await setUp();
	ali = await signIn("Ali");
	sana = await signIn("Sana");
});

const ask = (token: string | undefined, method: string, params: object) =>
	visit("/mcp", {
		method: "POST",
		headers: {
			host: "localhost",
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
			...(token && { authorization: `Bearer ${token}` }),
		},
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
	});

async function call(person: Person, method: string, params: object) {
	const response = await ask(person.token, method, params);
	expect(response.status).toBe(200);
	const text = await response.text();
	const line = text.split("\n").find((l) => l.startsWith("data: "));
	return JSON.parse(line ? line.slice(6) : text);
}
const tool = async (person: Person, name: string, args: object = {}) =>
	(await call(person, "tools/call", { name, arguments: args })).result;

it("answers 401 without a token, and says where to sign in", async () => {
	const response = await ask(undefined, "tools/list", {});
	expect(response.status).toBe(401);
	const header = response.headers.get("www-authenticate")!;
	const metadataUrl = header.match(/resource_metadata="([^"]+)"/)![1];

	const resource = await (await visit(metadataUrl)).json<{ resource: string; authorization_servers: string[] }>();
	expect(resource.resource).toBe("http://localhost/mcp");

	const server = await (await visit("/.well-known/oauth-authorization-server/api/auth")).json<Record<string, unknown>>();
	expect(server.issuer).toBe(resource.authorization_servers[0]);
	expect(server.client_id_metadata_document_supported).toBe(true);
	expect(server.registration_endpoint).toBeUndefined();
});

it("refuses a made-up token and a token that somebody changed", async () => {
	expect((await ask("made-up", "tools/list", {})).status).toBe(401);

	// Ali writes Sana's company into the token. The signature no longer fits.
	const [head, body, signature] = ali.token.split(".");
	const claims = JSON.parse(atob(body.replace(/-/g, "+").replace(/_/g, "/")));
	const forged = btoa(JSON.stringify({ ...claims, org_id: sana.companyId })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
	expect((await ask(`${head}.${forged}.${signature}`, "tools/list", {})).status).toBe(401);
});

it("refuses a real token that is expired, made for another server, or without the right scopes", async () => {
	// Signed with the server's own key, so only the contents can be the reason for a refusal.
	const auth = createAuth({ db: env.AUTH_DB, secret: env.BETTER_AUTH_SECRET, url: env.BETTER_AUTH_URL });
	const claims = JSON.parse(atob(ali.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
	const statusWith = async (changes: object) => {
		const { token } = await auth.api.signJWT({ body: { payload: { ...claims, ...changes } } });
		return (await ask(token, "tools/list", {})).status;
	};
	expect(await statusWith({})).toBe(200);
	expect(await statusWith({ aud: "https://another-server.example/mcp" })).toBe(401);
	expect(await statusWith({ iss: "https://another-server.example/api/auth" })).toBe(401);
	expect(await statusWith({ iat: claims.iat - 7200, exp: claims.iat - 3600 })).toBe(401);
	expect(await statusWith({ scope: "notes:read" })).toBe(403);
});

it("answers 429 after ten wrong passwords in a minute from one address", async () => {
	const tryOnce = () =>
		visit("/api/auth/sign-in/email", {
			method: "POST",
			headers: { origin: "http://localhost", "content-type": "application/json", "cf-connecting-ip": "203.0.113.7" },
			body: JSON.stringify({ email: "nobody@example.com", password: "wrong-password" }),
		});
	for (let i = 0; i < 10; i++) expect((await tryOnce()).status).toBe(401);
	expect((await tryOnce()).status).toBe(429);
});

it("refuses other websites, and plain http when the server is online", async () => {
	const origin = "https://evil.example";
	const check = await visit("/mcp", {
		method: "OPTIONS",
		headers: { host: "localhost", origin, "access-control-request-method": "POST" },
	});
	expect(check.status).toBe(403);
	const signInFrom = await visit("/api/auth/sign-in/email", {
		method: "POST",
		headers: { origin, "content-type": "application/json" },
		body: JSON.stringify({ email: "ali@example.com", password: "a-long-test-password" }),
	});
	expect(signInFrom.status).toBe(403);

	expect(isInsecure("http://notes.example/mcp", "https://notes.example")).toBe(true);
	expect(isInsecure("https://notes.example/mcp", "https://notes.example")).toBe(false);
	expect(isInsecure("http://localhost:5173/mcp", "http://localhost:5173")).toBe(false);
});

it("gives each new person a personal company, with them as its admin", async () => {
	expect(ali.companyId).not.toBe(sana.companyId);
	const { structuredContent } = await tool(ali, "list_company_members");
	expect(structuredContent.members).toEqual([{ name: "Ali", email: "ali@example.com", role: "admin" }]);
});

it("never shows or deletes another person's note", async () => {
	const { note } = (await tool(ali, "create_note", { customer: "Bilal", text: "10 bags of cement" })).structuredContent;

	expect((await tool(sana, "list_notes")).structuredContent.notes).toEqual([]);
	expect((await tool(sana, "get_note", { id: note.id })).isError).toBe(true);
	expect((await tool(sana, "delete_note", { id: note.id })).isError).toBe(true);
	expect((await call(sana, "resources/list", {})).result.resources).toEqual([]);
	expect((await call(sana, "resources/read", { uri: `note://${note.id}` })).error).toBeDefined();

	expect((await tool(ali, "get_note", { id: note.id })).structuredContent.note).toEqual(note);
	const { keys } = await env.NOTES.list();
	expect(keys.map((key) => key.name)).toContain(`org:${ali.companyId}:user:${ali.userId}:note:${note.id}`);
});

it("keeps notes apart inside one company, and the member list for admins", async () => {
	const { note } = (await tool(ali, "create_note", { customer: "Zara", text: "Wants a discount" })).structuredContent;
	const first = await signIn("Omar");
	await addMember(ali.companyId, first.userId, "member");

	// Omar is now in two companies, so the sign-in asks which one. The token carries the answer.
	const omar = await signIn("Omar", { isNew: false, companyId: ali.companyId });
	expect(omar.companyId).toBe(ali.companyId);
	expect((await tool(omar, "get_note", { id: note.id })).isError).toBe(true);

	const refused = await tool(omar, "list_company_members");
	expect(refused.isError).toBe(true);
	expect(refused.content[0].text).toContain("403");

	const seen = (await tool(ali, "list_company_members")).structuredContent.members;
	expect(seen.map((member: { name: string }) => member.name)).toEqual(["Ali", "Omar"]);

	// A new role counts on the next call, with the same token.
	await env.AUTH_DB.prepare("UPDATE member SET role = 'admin' WHERE organizationId = ? AND userId = ?")
		.bind(ali.companyId, omar.userId)
		.run();
	expect((await tool(omar, "list_company_members")).isError).toBeUndefined();

	// A removed member is out at once, and can't get a new token either.
	await env.AUTH_DB.prepare("DELETE FROM member WHERE organizationId = ? AND userId = ?")
		.bind(ali.companyId, omar.userId)
		.run();
	expect((await ask(omar.token, "tools/list", {})).status).toBe(403);
	const renewed = await askForToken({ grant_type: "refresh_token", refresh_token: omar.refreshToken });
	expect(renewed.status).toBeGreaterThanOrEqual(400);
});

it("gives a new token for a refresh token", async () => {
	const renewed = await askForToken({ grant_type: "refresh_token", refresh_token: sana.refreshToken });
	expect(renewed.status).toBe(200);
	const { access_token } = await renewed.json<{ access_token: string }>();
	expect((await ask(access_token, "tools/list", {})).status).toBe(200);
});

it("won't let a person choose a company they don't belong to", async () => {
	const { post } = browser();
	await post("/sign-in/email", { email: "sana@example.com", password: "a-long-test-password" });
	const response = await post("/organization/set-active", { organizationId: ali.companyId });
	expect(response.status).toBeGreaterThanOrEqual(400);
});

it("sends a code only to an address that the app has listed", async () => {
	const { path } = await startConnecting({ redirect_uri: "https://evil.example/callback" });
	const location = (await visit(path)).headers.get("location") ?? "";
	expect(location).not.toContain("evil.example/callback");
	expect(location).not.toContain("/sign-in");
});

it("refuses a wrong password, a changed sign-in link and closed addresses", async () => {
	const { post } = browser();
	expect((await post("/sign-in/email", { email: "ali@example.com", password: "wrong-password" })).status).toBe(401);
	expect((await visit("/sign-in?client_id=made-up")).status).toBe(400);
	for (const path of ["/organization/invite-member", "/organization/create", "/oauth2/register", "/token"]) {
		expect((await post(path, {})).status).toBe(404);
	}
});

it("shows who is asking on the consent page, as text and never as HTML", () => {
	expect(ali.consentPage).toContain("ali@example.com");
	expect(ali.consentPage).toContain("claude.ai");
	expect(ali.consentPage).toContain("Claude &#60;test&#62;");
	expect(ali.consentPage).not.toContain("<test>");
});

it("trusts only the documents of Claude and ChatGPT", async () => {
	expect(isTrustedClient("https://claude.ai/oauth/claude-code-client-metadata")).toBe(true);
	expect(isTrustedClient("https://chatgpt.com/oauth/client.json")).toBe(true);
	for (const address of ["https://evil.example/oauth/", "https://claude.ai.evil.example/oauth/x", "https://claude.ai/oauth/../share/x", "http://claude.ai/oauth/x", "claude"]) {
		expect(isTrustedClient(address)).toBe(false);
	}
	await expect(fetchClientMetadata("https://evil.example/")).rejects.toThrow("not on the list");
});

it.each([301, 302, 303, 307, 308])("refuses a client document that redirects with %i", async (status) => {
	vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status, headers: { location: "https://evil.example/" } }));
	await expect(fetchClientMetadata(CLIENT_ID)).rejects.toThrow("must not redirect");
});

it("lets 304 Not Modified through", async () => {
	vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 304 }));
	expect((await fetchClientMetadata(CLIENT_ID)).status).toBe(304);
});
