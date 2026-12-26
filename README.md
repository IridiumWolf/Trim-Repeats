# Trim Repeats

An AI Dungeon script by [IridiumWolf](https://play.aidungeon.com/profile/IridiumWolf) that cuts text the AI repeats from the story.

Sometimes the AI starts its reply by repeating the text right above it, or the action you just typed. This script compares the start of each reply with the end of the story and removes an exact repeat.

## What it does

- Catches whole paragraphs, single sentences, and repeats that start partway through a paragraph.
- Ignores differences in spacing, line breaks, double quotes and `>`. Anything reworded is left alone.
- Shows a short notice asking you to retry if the whole reply was a repeat.
- Keeps a tally in a story card called **Trim Repeats Log**. Delete the card to stop logging, or make one with that name to start again.
- Never changes the text sent to the AI, and works on cache-efficient models.

## Install

1. Open the [AI Dungeon website](https://aidungeon.com/) on a computer and edit your scenario.
2. In the **Details** tab, scroll down to **Scripting**, turn on **Scripts Enabled** and select **Edit Scripts**.
3. Replace everything in these two tabs, and leave **Input** and **Context** as they are:

| Tab | File |
|---|---|
| Library | [src/library.js](src/library.js) |
| Output | [src/output.js](src/output.js) |

4. Save.

**Already using other scripts?** Add the library to the end of your Library tab, and add `text = TrimRepeat(text);` inside the `modifier` function of your Output tab.

The default Context tab contains a `// @cache-compatible` line. Keep it, or the script won't run on cache-efficient models.

## Settings

These are at the top of [src/library.js](src/library.js):

| Setting | Default | What it does |
|---|---|---|
| `MIN_MATCH_CHARS` | `10` | Shortest repeat to cut. Raise it if short phrases get trimmed by accident. |
| `TAIL_ENTRIES` | `2` | How many recent story entries to compare against. |
| `DEBUG` | `true` | Set to `false` to turn the log card off. |

## License

[MIT](LICENSE)
