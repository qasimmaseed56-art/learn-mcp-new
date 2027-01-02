import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import type { Auth } from "./auth.ts";
import { companiesOf } from "./companies.ts";

// The three pages a person sees in the browser while they connect an app:
// sign in, choose a company (only for people in more than one), and consent.

const escape = (text: string) =>
	text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const SCOPE_TEXT: Record<string, string> = {
	"notes:read": "Read your notes",
	"notes:write": "Save and delete your notes",
	offline_access: "Stay connected, so you don't have to sign in each time",
};

function page(title: string, body: string, status = 200): Response {
	const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<link rel="stylesheet" href="/page.css">
<script src="/page.js" defer></script>
</head>
<body><main>
<h1>${escape(title)}</h1>
${body}
<p id="error" role="alert"></p>
</main></body>
</html>`;
	return new Response(html, {
		status,
		headers: {
			"content-type": "text/html; charset=utf-8",
			"cache-control": "no-store",
			// Only our own script and style may run, and no other site may show this page in a frame.
			"content-security-policy":
				"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
			"referrer-policy": "no-referrer",
			"x-content-type-options": "nosniff",
		},
	});
}

const signInPage = () =>
	page(
		"Sign in to Customer notes",
		`<form data-form="sign-in">
<label>Email <input name="email" type="email" autocomplete="username" required></label>
<label>Password <input name="password" type="password" autocomplete="current-password" required></label>
<button>Sign in</button>
</form>
<details>
<summary>No account yet? Create one</summary>
<form data-form="sign-up">
<label>Name <input name="name" autocomplete="name" maxlength="80" required></label>
<label>Email <input name="email" type="email" autocomplete="username" required></label>
<label>Password, at least 10 characters <input name="password" type="password" autocomplete="new-password" minlength="10" required></label>
<button>Create account</button>
</form>
</details>`,
	);

const problemPage = (text: string) => page("This link doesn't work", `<p>${escape(text)}</p>`, 400);

// Returns the page for this request, or null if the address is not one of our pages.
export async function showPage(request: Request, auth: Auth, db: D1Database): Promise<Response | null> {
	const url = new URL(request.url);
	if (request.method !== "GET") return null;

	if (url.pathname === "/page.js") return asset(SCRIPT, "text/javascript");
	if (url.pathname === "/page.css") return asset(STYLE, "text/css");
	if (!["/sign-in", "/choose-company", "/consent"].includes(url.pathname)) return null;

	// The sign-in server signs the app's request before it sends the person here.
	const { secret } = await auth.$context;
	if (!(await verifyOAuthQueryParams(url.search.slice(1), secret))) {
		return problemPage("It may be too old. Go back to Claude or ChatGPT and connect again.");
	}
	if (url.pathname === "/sign-in") return signInPage();

	const signedIn = await auth.api.getSession({ headers: request.headers });
	if (!signedIn) return Response.redirect(`${url.origin}/sign-in${url.search}`, 302);
	const companies = await companiesOf(db, signedIn.user.id);
	const who = `<p>You are signed in as <strong>${escape(signedIn.user.email)}</strong>.</p>`;
	const switchUser = `<button type="button" class="quiet" data-action="switch-user">Use another account</button>`;

	if (url.pathname === "/choose-company") {
		const choices = companies
			.map((c) => `<button type="button" data-action="choose" data-company="${escape(c.id)}">${escape(c.name)}</button>`)
			.join("\n");
		return page("Choose a company", `${who}<p>Which company's notes should the app use?</p>${choices}${switchUser}`);
	}

	const clientId = url.searchParams.get("client_id") ?? "";
	const client = await auth.api.getOAuthClientPublic({ query: { client_id: clientId }, headers: request.headers });
	const company = companies.find((c) => c.id === signedIn.session.activeOrganizationId);
	if (!company) return problemPage("You are not a member of this company. Connect again.");
	const returnTo = URL.parse(url.searchParams.get("redirect_uri") ?? "")?.host ?? "unknown";
	const scopes = (url.searchParams.get("scope") ?? "")
		.split(" ")
		.map((scope) => `<li>${escape(SCOPE_TEXT[scope] ?? scope)}</li>`)
		.join("");
	return page(
		`Let ${client.client_name ?? "this app"} use your notes?`,
		`${who}<p>Company: <strong>${escape(company.name)}</strong></p>
<p>The app may:</p><ul>${scopes}</ul>
<p>You will go back to <strong>${escape(returnTo)}</strong>.</p>
<button type="button" data-action="allow">Allow</button>
<button type="button" class="quiet" data-action="deny">Don't allow</button>
${switchUser}`,
	);
}

const asset = (body: string, type: string) =>
	new Response(body, {
		headers: { "content-type": `${type}; charset=utf-8`, "x-content-type-options": "nosniff" },
	});

// Runs in the browser. It sends what the person typed to the sign-in server, together
// with the signed request from the address bar, and goes where the answer says.
const SCRIPT = `
const oauth_query = location.search.slice(1);
const problem = document.getElementById("error");

async function send(path, body) {
	problem.textContent = "";
	const response = await fetch("/api/auth" + path, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
	const answer = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(answer.message || answer.error_description || "That didn't work (" + response.status + ").");
	return answer;
}

async function go(work) {
	const buttons = document.querySelectorAll("button");
	buttons.forEach((button) => (button.disabled = true));
	try {
		const answer = await work();
		if (!answer.url) throw new Error("Go back to Claude or ChatGPT and connect again.");
		location.href = answer.url;
	} catch (error) {
		problem.textContent = error.message;
		buttons.forEach((button) => (button.disabled = false));
	}
}

const actions = {
	allow: () => send("/oauth2/consent", { accept: true, oauth_query }),
	deny: () => send("/oauth2/consent", { accept: false, oauth_query }),
	choose: async (button) => {
		await send("/organization/set-active", { organizationId: button.dataset.company });
		return send("/oauth2/continue", { postLogin: true, oauth_query });
	},
	"switch-user": async () => {
		await send("/sign-out", {});
		return { url: "/sign-in" + location.search };
	},
};

document.addEventListener("submit", (event) => {
	event.preventDefault();
	const form = event.target;
	go(() => send("/" + form.dataset.form + "/email", { ...Object.fromEntries(new FormData(form)), oauth_query }));
});
document.addEventListener("click", (event) => {
	const button = event.target.closest("[data-action]");
	if (button) go(() => actions[button.dataset.action](button));
});
`;

const STYLE = `
:root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif; }
main { max-width: 24rem; margin: 10vh auto; padding: 0 1rem; }
h1 { font-size: 1.4rem; }
label { display: block; margin: 1rem 0; }
input { display: block; width: 100%; box-sizing: border-box; padding: .6rem; font: inherit; }
button { display: block; width: 100%; margin: .75rem 0; padding: .7rem; font: inherit; cursor: pointer; border: 0; border-radius: .4rem; background: #1f5fbf; color: #fff; }
button.quiet { background: transparent; color: inherit; border: 1px solid #888; }
button:disabled { opacity: .5; }
summary { margin-top: 1.5rem; cursor: pointer; }
#error { color: #c62828; font-weight: 600; }
`;
