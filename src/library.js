/* Trim Repeats by IridiumWolf — removes text the model has already written.

Models sometimes open a response by restating the end of the previous one. This finds the longest run that is both a tail of the story so far and a head of the new output, and cuts it. If nothing survives, the output is replaced with a notice asking the player to retry.

Runs on every output — typed actions, continues and retries alike.

   Library:  this file
   Output:   text = TrimRepeat(text)
   Context:  leave the default alone. Its @cache-compatible marker is what keeps this script running on cache-efficient models.
*/

const TrimRepeat = (function () {

  const DEBUG = true;

  const RETRY_NOTICE = "\n[ The AI repeated the previous passage. Please retry. ]\n";

  // Shortest overlap worth cutting, after normalising. Raise it if short coincidental phrases start being trimmed.
  const MIN_MATCH_CHARS = 10;

  // Ignored when comparing. A repeat often drops the closing quote of the passage it echoes, and action text may or may not carry its "> " marker.
  const IGNORED_CHARS = '"\u201C\u201D>';

  // How many history entries count as "the story so far". Two covers a repeat spanning the end of a passage and the action after it.
  const TAIL_ENTRIES = 2;

  // Put back in front of the surviving text so it does not run straight on from the previous output. null reuses whatever whitespace was at the cut, which keeps a continued sentence continued and a new paragraph new.
  const SEPARATOR = null;

  // Hide the percentage until the sample means something.
  const PERCENT_AFTER = 10;

  const LOG_TITLE    = "Trim Repeats Log";
  const LOG_TYPE     = "Script Config";
  const LOG_TRIGGER  = "trim-repeats-log";   // a slug, so the card never fires
  const MARK_TRIMMED = "✂️ ";
  const MARK_ERROR   = "⚠️ ";
  const EXCERPT_CHARS = 300;

  /* ---------------------------------------------------------------- text */

  function isIgnoredChar(character) {
    return IGNORED_CHARS.indexOf(character) !== -1;
  }

  // Collapse whitespace and drop the ignored characters. Case is preserved: the goal is to ignore punctuation and spacing, not wording.
  function normalize(text) {
    let kept = "";
    const source = String(text);
    for (let index = 0; index < source.length; index++) {
      const character = source.charAt(index);
      if (!isIgnoredChar(character)) kept += character;
    }
    return kept.replace(/\s+/g, " ").trim();
  }

  // Who wrote which part does not matter — a repeat can span the end of a passage and the player action after it.
  function storyTail() {
    if (typeof history === "undefined" || !history || !history.length) return "";
    return history.slice(-TAIL_ENTRIES)
      .map(entry => (entry && typeof entry.text === "string") ? entry.text.trim() : "")
      .filter(Boolean)
      .join("\n\n");
  }

  /* ------------------------------------------------------------- matching */

  // Longest run that is both a tail of `storyEnd` and a head of `outputStart`. Paragraph structure is deliberately ignored: a repeat can begin partway through a paragraph and run across the ones after it.
  function overlapLength(storyEnd, outputStart) {
    if (outputStart.length < MIN_MATCH_CHARS) return 0;
    const needle = outputStart.slice(0, MIN_MATCH_CHARS);

    // The earliest occurrence yields the longest tail, so the first candidate that checks out is the answer. Both ends must land on a word boundary.
    let found = storyEnd.indexOf(needle);
    while (found !== -1) {
      const tail = storyEnd.slice(found);
      const endsCleanly = tail.length === outputStart.length ||
                          outputStart.charAt(tail.length) === " ";
      const startsCleanly = found === 0 || storyEnd.charAt(found - 1) === " ";

      if (startsCleanly && endsCleanly && outputStart.slice(0, tail.length) === tail) {
        return tail.length;
      }
      found = storyEnd.indexOf(needle, found + 1);
    }
    return 0;
  }

  // Where the match ends in the raw string, so the surviving text keeps the exact spacing the model wrote. -1 if the raw text does not line up.
  function rawEndOfMatch(rawText, normalizedMatch) {
    let cursor = 0, matched = "";

    while (cursor < rawText.length && matched.length < normalizedMatch.length) {
      const character = rawText.charAt(cursor);
      if (!isIgnoredChar(character)) {
        if (/\s/.test(character)) {
          if (matched && matched.charAt(matched.length - 1) !== " ") matched += " ";
        } else {
          matched += character;
        }
      }
      cursor++;
      if (normalizedMatch.indexOf(matched) !== 0) return -1;
    }
    if (matched !== normalizedMatch) return -1;

    // Trailing ignored characters belong to the matched part.
    while (cursor < rawText.length && isIgnoredChar(rawText.charAt(cursor))) cursor++;
    if (cursor < rawText.length && !/\s/.test(rawText.charAt(cursor))) return -1;
    while (cursor < rawText.length && /\s/.test(rawText.charAt(cursor))) cursor++;
    return cursor;
  }

  function trimRepeatedStart(previousText, newText, report) {
    const storyEnd = normalize(previousText || "");
    const outputStart = normalize(newText || "");

    if (report) {
      report.push("  PREVIOUS ends:  " + JSON.stringify(excerpt(storyEnd.slice(-EXCERPT_CHARS))));
      report.push("  NEW begins:     " + JSON.stringify(excerpt(outputStart)));
    }

    if (!storyEnd || !outputStart) {
      if (report) report.push("  nothing to compare");
      return { text: newText, removed: 0 };
    }

    const matchLength = overlapLength(storyEnd, outputStart);
    if (!matchLength) {
      if (report) report.push("  no overlap");
      return { text: newText, removed: 0 };
    }

    const cut = rawEndOfMatch(newText, outputStart.slice(0, matchLength));
    if (cut === -1) {
      if (report) report.push("  matched " + matchLength + " chars but could not place it in the raw text");
      return { text: newText, removed: 0 };
    }

    let separator;
    if (typeof SEPARATOR === "string") {
      separator = SEPARATOR;
    } else {
      let start = cut;
      while (start > 0 && /\s/.test(newText.charAt(start - 1))) start--;
      separator = newText.slice(start, cut);
    }

    if (report) {
      report.push("  MATCHED " + matchLength + " chars:");
      report.push("    " + JSON.stringify(excerpt(newText.slice(0, cut))));
      report.push("  separator: " + JSON.stringify(separator));
    }

    return { text: separator + newText.slice(cut), removed: matchLength };
  }

  /* ------------------------------------------------------------ log card */

  function excerpt(text) {
    text = String(text);
    return text.length > EXCERPT_CHARS
      ? text.slice(0, EXCERPT_CHARS) + " …[+" + (text.length - EXCERPT_CHARS) + "]"
      : text;
  }

  // Matched on the base name, since the title gains a marker on active turns.
  function findLogCard() {
    return storyCards.find(card =>
      card && typeof card.title === "string" && card.title.indexOf(LOG_TITLE) !== -1);
  }

  // Numbers first: the card list truncates after very few characters.
  function logSummary() {
    const stats = (state.trimRepeat && state.trimRepeat.stats) || { clean: 0, trimmed: 0 };
    const checked = stats.clean + stats.trimmed;

    const lines = ["TRIMMED SO FAR: " + stats.trimmed, "CLEAN SO FAR: " + stats.clean];
    if (checked >= PERCENT_AFTER) {
      lines.push("REPEAT %: " + Math.round((stats.trimmed / checked) * 100));
    }
    lines.push("");
    lines.push("Full log of the last turn is in Notes.");
    lines.push("Never sent to the AI.");
    lines.push("Delete to stop logging. Remake a card with");
    lines.push("this name to start again.");
    return lines.join("\n");
  }

  function writeLog(reportLines, mark) {
    if (!DEBUG) return;

    const store = state.trimRepeat;
    const card = findLogCard();

    // Gone after we have seen one: the player deleted it, so stay out of the way. Nothing is latched — remaking the card resumes logging, and the counters kept running meanwhile.
    if (!card && store.logSeen) return;

    const body = reportLines.join("\n");
    const title = (mark || "") + LOG_TITLE;

    if (card) {
      card.description = body;
      card.entry = logSummary();
      if (card.title !== title) card.title = title;
      if (card.keys !== LOG_TRIGGER) card.keys = LOG_TRIGGER;
    } else {
      addStoryCard(LOG_TRIGGER, logSummary(), LOG_TYPE, title, body);
    }
    store.logSeen = true;
  }

  /* ----------------------------------------------------------------- main */

  return function TrimRepeat(text) {
    const report = [];
    try {
      const store = state.trimRepeat = state.trimRepeat || {};
      store.stats = store.stats || { clean: 0, trimmed: 0 };

      if (typeof text !== "string" || !text) return text;

      report.push("=== Trim Repeats (action " +
        ((typeof info === "object" && info) ? info.actionCount : "?") + ") ===");
      report.push("INCOMING (" + text.length + " chars):");
      report.push(excerpt(text));
      report.push("");

      const result = trimRepeatedStart(storyTail(), text, report);

      if (!result.text.trim()) {
        store.stats.trimmed++;
        report.push("");
        report.push("everything was a repeat -> showing the notice");
        writeLog(report, MARK_TRIMMED);
        return RETRY_NOTICE;
      }

      if (result.removed) store.stats.trimmed++; else store.stats.clean++;

      report.push("");
      report.push("RESULT (" + result.text.length + " chars)" +
        (result.removed ? ":" : ", unchanged:"));
      report.push(excerpt(result.text));

      writeLog(report, result.removed ? MARK_TRIMMED : "");
      return result.text;

    } catch (error) {
      report.push("EXCEPTION: " + error);
      try { writeLog(report, MARK_ERROR); } catch (ignored) {}
      return text;
    }
  };
})();