# Step 03 notes: Resources and Prompts

Live server: https://learn-mcp-step-03.hikmat-mcp.workers.dev/mcp
Route: Semester edition
Hours: 3

## What I built and how to run it

In my own words:

- Main ne customers ke notes sambhalne wala MCP server banaya. Note database mein mehfooz hota hai. Is step mein do nayi cheezein jorin: prompt aur resource.

The server keeps customer notes in a Cloudflare Workers KV database. Step 03 added a resource for each note, one prompt and an optional tag on notes. It has no login yet, so anyone with the link can use it, and it must hold made-up customers only.

Run these in `step-03-resources-and-prompts/`:

| Command | What it does |
| --- | --- |
| `npm install` | Downloads the packages |
| `npm run dev` | Runs the server on this computer at `http://localhost:5173/mcp` |
| `npm test` | Checks the tools, the resources and the prompt |
| `npm run typecheck` | Checks the TypeScript |
| `npx cf deploy` | Puts the server online |

## My decisions

- Sirf banawati customers ke notes rakhe, kyun ke abhi login nahi hai.
- Server ko Claude aur ChatGPT dono mein check kiya.

## Tool, resource or prompt?

Claude wrote this section, as part 5 of the step asks.

| Feature | What it is | Who picks it | Why |
| --- | --- | --- | --- |
| `create_note` | Tool | The model | It changes data, and the model knows from the chat when a note is needed |
| `list_notes` | Tool | The model | The model needs the notes to answer a question, without the user attaching them |
| `get_note` | Tool | The model | The model reads one note when it has its id |
| `delete_note` | Tool | The model | It changes data, so the app can ask the user first |
| `note://{id}` | Resource | The user or the app | It is read-only data that someone can attach to a chat |
| `summarize_notes` | Prompt | The user | It is a request that the user repeats in the same words |

Nothing has to move. `get_note` and the resource return the same note, and both are useful: many apps show tools only.

## Why MCP prompts are rarely used today

Claude wrote this section, as part 4 of the step asks.

- A prompt helps only when the app has a menu for it. The user has to find the menu and pick the prompt.
- A skill served over MCP (step 10) is picked by the model. It loads when the task needs it, so the user can ask in their own words.
- A skill therefore doesn't depend on a prompt menu, but the app must be able to load skills.

## What the apps showed on 1 January 2027

- **Claude:** the `+` and `/` menus did not show the prompt or the resources. I pasted the prompt's text into the chat. Claude called `list_notes` and wrote the summary (`claude.png`).
- **ChatGPT:** the `/` menu did not show the prompt. I pasted the same text, and ChatGPT wrote a summary for Bilal and Sana (`chatgpt.png`).
- **MCP Inspector:** it shows both. I opened Bilal's note as a resource (`inspector-resource.png`). On 2 January 2027 I opened the `summarize_notes` prompt with Get Prompt, and it returned the ready-made message (`inspector-prompt.png`).
- **One problem:** ChatGPT's first summary had 4 notes: Sana twice, Ali and Bilal. ChatGPT had saved Sana's note on the Step 02 server and then read both servers, because both have the same tools. When the message named only Notes-Step-3, the note went to the right database and the summary was right.

## The list-changed notification

Claude ran this check with two curl commands against `npm run dev`. One held a `subscriptions/listen` stream open. The other created a note, and `notifications/resources/list_changed` arrived on the open stream.

The message reaches only clients with an open stream on the same handler. That is fine here, because an app can ask for the list again with `resources/list`.

## Practice

Practice:

## Reflection

- What I learned: MCP server kya hai aur AI se kaise jurta hai.
- What was hard, and how I got past it: Teen cheezein mushkil lagin: itne saare naye terms yaad rakhna, yeh samajhna ke kaun kya kaam karta hai (Claude, server, database), aur tool, resource aur prompt ka farq. Abhi bhi poori samajh nahi aayi, doc se dobara parhunga.
- What I will learn next on my own: Teen cheezein: login kaise lagta hai, code parhna, aur apna naya MCP server banana.
