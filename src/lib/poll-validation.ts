import { isPollType, type PollType } from "./enums";
import { isIsoDate } from "./format";

export type PollInput = {
  type: PollType;
  topic: string | null;
  options: string[];
};

export type PollInputResult =
  | { ok: true; data: PollInput }
  | { ok: false; message: string; fieldErrors: Record<string, string> };

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 8;
const MAX_TOPIC = 120;
const MAX_LABEL = 100;

function fail(
  message: string,
  fieldErrors: Record<string, string>,
): PollInputResult {
  return { ok: false, message, fieldErrors };
}

/**
 * Validates and normalizes a poll form. Date options become sorted, deduplicated
 * ISO dates; other options keep their order and lose surrounding whitespace.
 */
export function parsePollInput(raw: {
  type?: string;
  topic?: string;
  options: string[];
}): PollInputResult {
  const type = raw.type ?? "";
  if (!isPollType(type)) {
    return fail("Choose a type of poll.", { type: "Choose a type of poll." });
  }

  const options = raw.options.map((value) => value.trim()).filter(Boolean);
  if (options.length < MIN_OPTIONS) {
    return fail(`Add at least ${MIN_OPTIONS} options.`, {
      options: `Add at least ${MIN_OPTIONS} options.`,
    });
  }
  if (options.length > MAX_OPTIONS) {
    return fail(`Use at most ${MAX_OPTIONS} options.`, {
      options: `Use at most ${MAX_OPTIONS} options.`,
    });
  }

  if (type === "DATE") {
    if (options.some((value) => !isIsoDate(value))) {
      return fail("Pick a real date for every option.", {
        options: "Pick a real date for every option.",
      });
    }
    const unique = new Set(options);
    if (unique.size !== options.length) {
      return fail("Each date can appear only once.", {
        options: "Each date can appear only once.",
      });
    }
    return {
      ok: true,
      data: { type, topic: null, options: [...options].sort() },
    };
  }

  const labels = options.map((value) => value.replace(/\s+/g, " "));
  if (labels.some((label) => label.length > MAX_LABEL)) {
    return fail(`Keep each option under ${MAX_LABEL} characters.`, {
      options: `Keep each option under ${MAX_LABEL} characters.`,
    });
  }
  const uniqueLabels = new Set(labels.map((label) => label.toLowerCase()));
  if (uniqueLabels.size !== labels.length) {
    return fail("Each option must be different.", {
      options: "Each option must be different.",
    });
  }

  if (type === "OTHER") {
    const topic = (raw.topic ?? "").trim();
    if (!topic) {
      return fail("Give the poll a topic.", { topic: "Give the poll a topic." });
    }
    if (topic.length > MAX_TOPIC) {
      return fail(`Keep the topic under ${MAX_TOPIC} characters.`, {
        topic: `Keep the topic under ${MAX_TOPIC} characters.`,
      });
    }
    return { ok: true, data: { type, topic, options: labels } };
  }

  return { ok: true, data: { type, topic: null, options: labels } };
}

/** A single added option on an open poll. */
export function parseOptionLabel(raw: string | undefined): Record<string, string> {
  const label = (raw ?? "").trim();
  if (!label) return { option: "Type an option first." };
  if (label.length > MAX_LABEL) {
    return { option: `Keep the option under ${MAX_LABEL} characters.` };
  }
  return {};
}
