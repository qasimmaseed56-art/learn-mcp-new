// Claude and ChatGPT say who they are with a Client ID Metadata Document: a small
// JSON file on their own website. Our sign-in server fetches it. This file decides
// which addresses it may fetch, so nobody can make it call an address of their choice.

const TRUSTED_CLIENTS = ["https://claude.ai/oauth/", "https://chatgpt.com/oauth/"];
const TRUSTED_ORIGINS = TRUSTED_CLIENTS.map((client) => new URL(client).origin);

// Only the documents of Claude and ChatGPT may be used as a client id.
export function isTrustedClient(clientId: string): boolean {
	const url = URL.parse(clientId);
	return url !== null && TRUSTED_CLIENTS.some((client) => url.href.startsWith(client));
}

// Fetches a document, and never follows it to another address. 304 (Not Modified) is not
// a redirect: it says that the copy we already have is still good, so it goes through.
export async function fetchClientMetadata(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
	const request = new Request(input, { ...init, redirect: "manual" });
	if (!TRUSTED_ORIGINS.includes(new URL(request.url).origin)) {
		throw new TypeError("This address is not on the list of trusted AI apps.");
	}
	const response = await fetch(request);
	if ([301, 302, 303, 307, 308].includes(response.status)) {
		throw new TypeError("A client metadata document must not redirect.");
	}
	return response;
}
