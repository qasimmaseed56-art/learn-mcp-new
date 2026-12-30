# Step 01 notes: Hello World: A Minimal Remote MCP Server on Cloudflare

Live server: https://learn-mcp-step-01.hikmat-mcp.workers.dev/mcp
Route: Semester edition
Hours: 3

## What I built and how to run it

In my own words:

- Mera server yeh do kaam karta hai: greet aur time.
- Yeh ab internet par chal raha hai.
- Ise yeh do AI istemal kar sakte hain: Claude aur ChatGPT.

The server has two tools: `greet` (needs a `name`) and `get_time` (takes an optional `timezone`). It has no login yet, so anyone with the link can call them.

Run these in `step-01-hello-world/`:

| Command | What it does |
| --- | --- |
| `npm install` | Downloads the packages |
| `npm run dev` | Runs the server on this computer at `http://localhost:5173/mcp` |
| `npm test` | Sends 20 `greet` calls at once and checks that each gets its own name |
| `npm run typecheck` | Checks the TypeScript |
| `npx cf deploy` | Puts the server online |

## My decisions

- Server ke link ke liye naam `hikmat-mcp` chuna, kyun ke mere account ka naam isi par hai.

## Practice

Practice:

## Reflection

- What I learned:
- What was hard, and how I got past it: Inspector ka page khud nahi khula. Phir link se khol liya.
- What I will learn next on my own: Sab kuch.
