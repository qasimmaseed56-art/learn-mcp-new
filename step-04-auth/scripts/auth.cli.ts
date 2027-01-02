// Only for Better Auth's command line tool, which writes the SQL for the sign-in tables:
//   npm run auth:generate
// It can't read a D1 database, so it looks at an empty one in memory. Nothing here is deployed.
import { DatabaseSync } from "node:sqlite";
import { createAuth } from "../src/auth.ts";

export const auth = createAuth({
	db: new DatabaseSync(":memory:") as unknown as D1Database,
	secret: "only-for-the-command-line-tool-never-deployed",
	url: "http://localhost:5173",
});
