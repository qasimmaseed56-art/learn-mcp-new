# Step 02 notes: Designing Good Tools

Live server: https://learn-mcp-step-02.hikmat-mcp.workers.dev/mcp
Route: Semester edition
Hours: 3 or 4 (an estimate)

## What I built and how to run it

In my own words:

- Mera Step 02 ka server yeh kaam karta hai: note likhta hai aur delete.

The server keeps a diary of customer notes in Cloudflare Workers KV. It has four tools: `create_note`, `list_notes`, `get_note` and `delete_note`. It has no login yet, so anyone with the link can use it, and it must hold made-up customers only.

Run these in `step-02-tool-design/`:

| Command | What it does |
| --- | --- |
| `npm install` | Downloads the packages |
| `npm run dev` | Runs the server on this computer at `http://localhost:5173/mcp` |
| `npm test` | Checks all four tools, their error messages and their safety hints |
| `npm run typecheck` | Checks the TypeScript |
| `npx cf deploy` | Puts the server online |

The bad and good tool comparison is in `comparison.md`.

## My decisions

- Connector ka naam `Customer-Notes` Claude ne suggest kiya tha. Mujhe theek laga, is liye yahi rakha.

## Practice

Practice:

## Reflection

- What I learned: Claude note mitane se pehle poochta hai.
- What was hard, and how I got past it: Sab kuch mushkil laga.
- What I will learn next on my own: Yehi cheez dobara, aaram se samajhna.
