import { applyD1Migrations } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { expect, vi } from "vitest";

// Signs a made-up person in, the way Claude does it: with the real pages, the real
// database tables and a real token. Only Claude's own website is played by this file.

export const CLIENT_ID = "https://claude.ai/oauth/test-client";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const PASSWORD = "a-long-test-password";

export async function setUp() {
	const { TEST_MIGRATIONS } = env as unknown as { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] };
	await applyD1Migrations(env.AUTH_DB, TEST_MIGRATIONS);
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const { url } = new Request(input, init);
		if (url !== CLIENT_ID) throw new Error(`The server tried to fetch ${url}`);
		return Response.json({
			client_id: CLIENT_ID,
			client_name: "Claude <test>",
			redirect_uris: [REDIRECT],
			grant_types: ["authorization_code", "refresh_token"],
			response_types: ["code"],
			token_endpoint_auth_method: "none",
		});
	});
}

export const visit = (path: string, init: RequestInit = {}) =>
	exports.default.fetch(new URL(path, "http://localhost").href, { redirect: "manual", ...init });

// One person's browser: it keeps the cookie, like a real one.
export function browser() {
	let cookie = "";
	const keep = (response: Response) => {
		for (const line of response.headers.getSetCookie()) cookie = line.split(";")[0];
		return response;
	};
	return {
		open: async (path: string) => keep(await visit(path, { headers: { cookie, accept: "text/html" } })),
		post: async (path: string, body: object) =>
			keep(
				await visit(`/api/auth${path}`, {
					method: "POST",
					headers: { cookie, origin: "http://localhost", "content-type": "application/json" },
					body: JSON.stringify(body),
				}),
			),
	};
}

const base64url = (bytes: ArrayBuffer) =>
	btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");

export async function startConnecting(changes: Record<string, string> = {}) {
	const verifier = crypto.randomUUID() + crypto.randomUUID();
	const challenge = base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
	const query = new URLSearchParams({
		response_type: "code",
		client_id: CLIENT_ID,
		redirect_uri: REDIRECT,
		scope: "notes:read notes:write offline_access",
		resource: "http://localhost/mcp",
		state: "test",
		code_challenge: challenge,
		code_challenge_method: "S256",
		...changes,
	});
	return { verifier, path: `/api/auth/oauth2/authorize?${query}` };
}

export const askForToken = (body: Record<string, string>) =>
	visit("/api/auth/oauth2/token", {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({ client_id: CLIENT_ID, resource: "http://localhost/mcp", ...body }),
	});

// Goes through the whole sign-in and returns the token. companyId is for people in more than one company.
export async function signIn(name: string, { isNew = true, companyId = "" } = {}) {
	const email = `${name.toLowerCase()}@example.com`;
	const { open, post } = browser();
	const { verifier, path } = await startConnecting();

	const signInPage = (await open(path)).headers.get("location")!;
	expect(signInPage).toContain("/sign-in?");
	expect((await open(signInPage)).status).toBe(200);

	const oauthQuery = (address: string) => new URL(address, "http://localhost").search.slice(1);
	const signedIn = await post(isNew ? "/sign-up/email" : "/sign-in/email", {
		name,
		email,
		password: PASSWORD,
		oauth_query: oauthQuery(signInPage),
	});
	expect(signedIn.status).toBe(200);
	let { url } = await signedIn.json<{ url: string }>();

	if (url.includes("/choose-company?")) {
		expect(await (await open(url)).text()).toContain(companyId);
		expect((await post("/organization/set-active", { organizationId: companyId })).status).toBe(200);
		const next = await post("/oauth2/continue", { postLogin: true, oauth_query: oauthQuery(url) });
		({ url } = await next.json<{ url: string }>());
	}

	let consentPage = "";
	if (url.includes("/consent?")) {
		consentPage = await (await open(url)).text();
		const allowed = await post("/oauth2/consent", { accept: true, oauth_query: oauthQuery(url) });
		({ url } = await allowed.json<{ url: string }>());
	}
	expect(url).toContain(`${REDIRECT}?`);

	const answer = await askForToken({
		grant_type: "authorization_code",
		code: new URL(url).searchParams.get("code")!,
		code_verifier: verifier,
		redirect_uri: REDIRECT,
	});
	expect(answer.status).toBe(200);
	const tokens = await answer.json<{ access_token: string; refresh_token: string }>();
	const claims = JSON.parse(atob(tokens.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
	return {
		token: tokens.access_token,
		refreshToken: tokens.refresh_token,
		userId: claims.sub as string,
		companyId: claims.org_id as string,
		consentPage,
	};
}

// Adds a person to somebody else's company, as an admin of it would.
export const addMember = (companyId: string, userId: string, role: "member" | "admin") =>
	env.AUTH_DB.prepare("INSERT INTO member (id, organizationId, userId, role, createdAt) VALUES (?, ?, ?, ?, ?)")
		.bind(crypto.randomUUID(), companyId, userId, role, new Date().toISOString())
		.run();
