# Step 04 notes: Authorization with Better Auth and D1

Live server: https://learn-mcp-step-04.hikmat-mcp.workers.dev/mcp
Route: Semester edition
Hours: 2.5
Defence video: still to come. My teacher asked for it at the end, after the other work.

## What I built and how to run it

In my own words:

- Main ne apne notes wale server par login lagaya, taake har dukaandar sirf apne notes dekhe.

The server keeps customer notes in Workers KV, and now a person must sign in first. Better Auth is the sign-in server and keeps people, companies and tokens in Cloudflare D1. Each person sees only their own notes. The notes are made up.

Run these in `step-04-auth/`:

| Command | What it does |
| --- | --- |
| `npm install` | Downloads the packages |
| `npm run secrets:make` | Makes the two secret files, which git ignores |
| `npm run dev` | Runs the server on this computer at `http://localhost:5173/mcp` |
| `npm test` | Checks sign-in, tokens, notes and roles |
| `npm run typecheck` | Checks the TypeScript |
| `npm run deploy` | Puts the server online, with its secret |

## My decisions

- Login ke liye email aur password chuna, kyun ke naya account nahi banana parta.

## Tested with two people on 2 January 2027

- Ali signed in from Claude and saved a note for Bilal (`claude-note-saved.png`).
- Sana signed in from ChatGPT (`sign-in-sana.png`) and saw 0 notes (`chatgpt-sana-no-notes.png`).
- Sana saved a note for Hamza (`chatgpt.png`). About a minute later, Ali's list in Claude still had only Bilal's note.
- After the last deploy, Claude still showed Ali's account, as admin, with only Bilal's note (`claude.png`).

The sign-in page first failed in Chrome with a network error (`ERR_QUIC_PROTOCOL_ERROR`). The server answered normally from another network, so the cause was probably the connection, but this was not proven.

## Security review

Claude wrote this section, as part 8 of the step asks.

| What was checked | Result |
| --- | --- |
| Token | A missing, made-up, changed or expired token gets 401. So does a token made for another server. A token with too few scopes gets 403 |
| Company and role | The company comes from the signed token. The role is looked up in D1 on every request, so a removed member is out at once |
| Redirect addresses | A code goes only to an address that the app has listed, and PKCE with S256 is required |
| Apps | Only the documents of Claude and ChatGPT are accepted. The fetcher refuses 301, 302, 303, 307 and 308, and lets 304 through. Each has a test |
| Other websites (CORS) | Another website can't call `/mcp` or the sign-in from a browser: 403 |
| Passwords | Better Auth saves a hash. Ten wrong tries in a minute from one address give 429 |
| Secrets | They are in ignored files and in Cloudflare, never in git |
| Packages | No known problem in the packages that run online. `npm audit` reports 6 in the development tools, all from `ws` |

**Fixed in this review:** the server also answered over plain `http`, where a token could be read on the way. It now refuses `http` online.

**Known limits, to solve before real customers:**

- An email address is not checked, so anyone can sign up with any address.
- Sign-up says when an address is already in use.
- The try limit counts per internet address, so somebody with many addresses gets more tries.

## Practice

Practice:

## Reflection

- What I learned: Login se har bande ke notes alag rehte hain. KV mein notes aur D1 mein login walon ka record hota hai. Token login ka saboot hota hai.
- What was hard, and how I got past it: Secret ka matlab samajhna mushkil laga. Abhi poori tarah hal nahi hua.
- What I will learn next on my own: Practice, practice until perfect.
