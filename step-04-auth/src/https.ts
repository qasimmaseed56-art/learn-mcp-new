// A token must never travel without encryption. When the server's own address is https,
// a request over plain http is refused. On your own computer, http://localhost stays allowed.
export function isInsecure(requestUrl: string, serverUrl: string): boolean {
	return new URL(serverUrl).protocol === "https:" && new URL(requestUrl).protocol !== "https:";
}
