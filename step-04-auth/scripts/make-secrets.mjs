// Makes two secrets, and never shows them:
//   .dev.vars         for `npm run dev` on this computer
//   .dev.vars.online  for the deployed server (`npm run deploy` sends it to Cloudflare)
// Git ignores both files. A file that is already there stays as it is.
import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

for (const file of [".dev.vars", ".dev.vars.online"]) {
	if (existsSync(file)) {
		console.log(`${file} is already there. I left it as it is.`);
	} else {
		writeFileSync(file, `BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}\n`);
		console.log(`${file} is ready. Keep it private.`);
	}
}
