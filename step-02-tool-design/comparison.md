# A bad tool and a good tool

Both tools save a note. The bad one is in `examples/bad-tool.ts` and the server never uses it. The good one is `create_note` in `src/index.ts`.

| | Bad: `do_it` | Good: `create_note` |
| --- | --- | --- |
| Name | Says nothing about notes | Says the action and the thing |
| Description | None | Says what it does and when to use it |
| Input | `data`, which can be anything | `customer` and `text`, both required, with length limits |
| Answer | `ok` | Says who the note is for and gives its id |
| Safety | No annotations, so the host has to assume the worst | Marked as adding data, not deleting it |

## Why the good one gets called correctly more often

The model never sees the code. It sees only the name, the description and the input schema.

- **Picking the tool.** For "write down that Ali wants a price list", the words "save", "note" and "customer" in `create_note` match the request. Nothing in `do_it` does.
- **Filling the inputs.** `create_note` asks for a customer and a text. With `do_it` the model has to guess the shape of `data`, and `list_notes` can't show a note saved in the wrong shape.
- **Doing the next thing.** The id in the answer lets the model open or delete that note later. `ok` gives it nothing to use.
