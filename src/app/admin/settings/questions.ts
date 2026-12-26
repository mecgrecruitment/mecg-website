export type IntakeQuestion = {
  key: string;
  prompt: string;
  inputType: "short_text" | "long_text" | "url" | "select";
  required: boolean;
  options: string[];
  maxWords: number | null;
};

export const KEY_PATTERN = /^[a-z][a-z0-9_]{0,79}$/;

const INPUT_TYPES = new Set(["short_text", "long_text", "url", "select"]);

// A malformed row must not silently render as an empty editor, which would then
// save an empty question set over a good one.
export function nextQuestionKey(questions: ReadonlyArray<{ key: string }>) {
  const used = new Set(questions.map((question) => question.key));
  let number = 1;
  while (used.has(`question_${number}`)) number += 1;
  return `question_${number}`;
}

export function parseQuestions(value: unknown): IntakeQuestion[] | null {
  if (!Array.isArray(value) || value.length > 25) return null;
  const questions: IntakeQuestion[] = [];
  const keys = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const row = entry as Record<string, unknown>;
    if (typeof row.key !== "string" || !KEY_PATTERN.test(row.key) || keys.has(row.key)) return null;
    keys.add(row.key);
    if (typeof row.prompt !== "string" || !row.prompt.trim() || row.prompt.trim().length > 2000) return null;
    if (typeof row.required !== "boolean") return null;
    if (typeof row.inputType !== "string" || !INPUT_TYPES.has(row.inputType)) return null;
    if (!Array.isArray(row.options) || row.options.length > 50) return null;
    const options: string[] = [];
    const optionSet = new Set<string>();
    for (const option of row.options) {
      if (typeof option !== "string" || !option.trim() || option.trim().length > 200) return null;
      const normalized = option.trim();
      if (optionSet.has(normalized)) return null;
      optionSet.add(normalized);
      options.push(normalized);
    }
    if (row.inputType === "select" && options.length === 0) return null;
    const maxWords = row.maxWords == null
      ? null
      : typeof row.maxWords === "number" && Number.isInteger(row.maxWords) && row.maxWords >= 1 && row.maxWords <= 2000
        ? row.maxWords
        : undefined;
    if (maxWords === undefined) return null;
    questions.push({
      key: row.key,
      prompt: row.prompt.trim(),
      inputType: row.inputType as IntakeQuestion["inputType"],
      required: row.required,
      options,
      maxWords,
    });
  }
  return questions;
}
