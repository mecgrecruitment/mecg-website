"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { requestCycleChange } from "./cycle-request";
import { KEY_PATTERN, parseQuestions, type IntakeQuestion, nextQuestionKey } from "./questions";

const INPUT_TYPES: ReadonlyArray<readonly [IntakeQuestion["inputType"], string]> = [
  ["long_text", "Long answer"],
  ["short_text", "Short answer"],
  ["url", "Link"],
  ["select", "Choice"],
];

// The whole ordered list is submitted at once. The RPC replaces the set in one
// statement, so a reorder cannot land half-applied, and the client never has to
// reconcile per-row ids it does not own.
export default function QuestionEditor({
  cycleId,
  initial,
  revision,
  locked,
}: {
  cycleId: string;
  initial: IntakeQuestion[];
  revision: string;
  locked: boolean;
}) {
  const router = useRouter();
  const [expectedRevision, setExpectedRevision] = useState(revision);
  const [questions, setQuestions] = useState(initial);
  const [pending, setPending] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const update = (index: number, patch: Partial<IntakeQuestion>) => {
    setQuestions((current) => current.map((question, at) => (at === index ? { ...question, ...patch } : question)));
  };

  const move = (index: number, delta: number) => {
    setQuestions((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const duplicateKeys = questions
    .map((question) => question.key)
    .filter((key, index, all) => all.indexOf(key) !== index);
  const validated = parseQuestions(questions.map((question) => ({
    ...question,
    options: question.inputType === "select" ? question.options.filter((option) => option.trim()) : [],
  })));

  async function save() {
    if (pending || needsReload || locked || !validated) return;
    setPending(true);
    setError("");
    setNotice("");
    const result = await requestCycleChange(cycleId, { action: "SET_APPLICATION_QUESTIONS", expectedRevision, questions: validated });
    setPending(false);
    if (result.kind !== "saved") {
      setNeedsReload(result.kind !== "rejected");
      setError(result.reason);
      return;
    }
    setExpectedRevision(result.revision);
    setQuestions(validated);
    setNotice(`Saved ${questions.length} question${questions.length === 1 ? "" : "s"}.`);
    router.refresh();
  }

  return (
    <section className="workspace-panel rounded-xl bg-paper p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2>Application questions</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            These are the written prompts on the public application, in order.
          </p>
        </div>
        <span className="tabular text-xs text-muted">{locked ? initial.length : questions.length} of 25</span>
      </div>

      {locked ? (
        <>
          <p className="mt-3 text-sm text-muted">Submissions have started. Applicants keep the original wording of each prompt.</p>
          <ol className="cycle-prompts">{initial.map((question) => <li key={question.key}>
            <p>{question.prompt}</p>
            <span>{question.required ? "Required" : "Optional"}{question.maxWords ? ` · ${question.maxWords} words` : ""}</span>
            {question.inputType === "select" && <p>{question.options.join(" · ")}</p>}
          </li>)}</ol>
        </>
      ) : (
        <fieldset disabled={pending} className="min-w-0">
          <ol className="mt-4 flex flex-col gap-3">
            {questions.map((question, index) => (
              <li key={index} className="rounded-xl bg-white p-4 inset-ring inset-ring-line">
                <div className="flex items-start justify-between gap-3">
                  <span className="tabular text-xs font-semibold text-muted">{index + 1}</span>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => move(index, -1)} disabled={pending || needsReload || index === 0} aria-label={`Move question ${index + 1} up`} className="inline-flex size-10 items-center justify-center rounded-full text-muted hover:bg-mecg-blue/10 disabled:opacity-35">&uarr;</button>
                    <button type="button" onClick={() => move(index, 1)} disabled={pending || needsReload || index === questions.length - 1} aria-label={`Move question ${index + 1} down`} className="inline-flex size-10 items-center justify-center rounded-full text-muted hover:bg-mecg-blue/10 disabled:opacity-35">&darr;</button>
                    <button type="button" onClick={() => setQuestions((current) => current.filter((_, at) => at !== index))} disabled={pending || needsReload} aria-label={`Remove question ${index + 1}`} className="inline-flex min-h-10 items-center rounded-full px-3 text-xs font-semibold text-danger hover:bg-danger-wash disabled:opacity-45">Remove</button>
                  </div>
                </div>

                <label className="mt-2 block text-sm font-medium">
                  Prompt
                  <textarea
                    readOnly={needsReload}
                    value={question.prompt}
                    onChange={(event) => update(index, { prompt: event.target.value })}
                    rows={2}
                    maxLength={2000}
                    className="mt-2 w-full rounded-xl bg-wash p-3 text-sm inset-ring inset-ring-line-strong outline-none focus:shadow-[inset_0_0_0_2px_var(--color-mecg-orange)]"
                  />
                </label>

                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <label className="block text-sm font-medium">
                    Key
                    <input
                      maxLength={80}
                      readOnly={needsReload}
                      value={question.key}
                      onChange={(event) => update(index, { key: event.target.value })}
                      aria-invalid={!KEY_PATTERN.test(question.key)}
                      className="mt-2 min-h-11 w-48 rounded-xl bg-wash px-3 tabular text-xs inset-ring inset-ring-line-strong outline-none"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Answer type
                    <select
                      disabled={needsReload}
                      value={question.inputType}
                      onChange={(event) => {
                        const inputType = event.target.value as IntakeQuestion["inputType"];
                        update(index, { inputType, maxWords: inputType === "long_text" ? question.maxWords : null });
                      }}
                      className="select-control mt-2 w-48 text-sm"
                    >
                      {INPUT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label className="inline-flex min-h-11 items-center gap-2 text-sm font-medium">
                    <input type="checkbox" disabled={needsReload} checked={question.required} onChange={(event) => update(index, { required: event.target.checked })} className="size-4" />
                    Required
                  </label>
                  {question.inputType === "long_text" && (
                    <label className="block text-sm font-medium">
                      Word limit <span className="font-normal text-muted">Optional</span>
                      <input
                        type="number"
                        min={1}
                        max={2000}
                        readOnly={needsReload}
                        value={question.maxWords ?? ""}
                        onChange={(event) => update(index, { maxWords: event.target.value ? Number(event.target.value) : null })}
                        className="mt-2 min-h-11 w-32 rounded-xl bg-wash px-3 text-sm inset-ring inset-ring-line-strong outline-none"
                      />
                    </label>
                  )}
                </div>
                {question.inputType === "select" && (
                  <label className="mt-3 block text-sm font-medium">
                    Choices <span className="font-normal text-muted">One per line</span>
                    <textarea
                      readOnly={needsReload}
                      value={question.options.join("\n")}
                      onChange={(event) => update(index, {
                        options: event.target.value.split("\n"),
                      })}
                      rows={4}
                      aria-invalid={!question.options.some((option) => option.trim())}
                      className="mt-2 w-full rounded-xl bg-wash p-3 text-sm inset-ring inset-ring-line-strong outline-none focus:shadow-[inset_0_0_0_2px_var(--color-mecg-orange)]"
                    />
                  </label>
                )}
                {!KEY_PATTERN.test(question.key) && (
                  <p className="mt-2 text-xs text-danger">Keys are lowercase letters, digits, and underscores, starting with a letter.</p>
                )}
              </li>
            ))}
          </ol>

          {!questions.length && (
            <p className="mt-4 rounded-xl border-[1.5px] border-dashed border-line p-6 text-center text-sm text-muted">
              No written prompts. The rest of the application still applies.
            </p>
          )}

          {!needsReload && <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={pending || questions.length >= 25}
              onClick={() => setQuestions((current) => [...current, { key: nextQuestionKey(current), prompt: "", inputType: "long_text", required: true, options: [], maxWords: null }])}
              className="button-secondary text-sm"
            >
              + Add question
            </button>
            <button type="button" disabled={pending || !validated} onClick={() => void save()} className="button-primary">
              {pending ? "Saving…" : "Save questions"}
            </button>
            {duplicateKeys.length > 0 && <p className="text-sm text-danger">Two questions use the key “{duplicateKeys[0]}”. Give each one a unique key.</p>}
            {!validated && duplicateKeys.length === 0 && <p className="text-sm text-danger">Check each prompt, key and word limit. Choice questions need 1–50 distinct options of up to 200 characters.</p>}
          </div>}
        </fieldset>
      )}

      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      {needsReload && <button type="button" className="button-secondary mt-3" onClick={() => window.location.reload()}>Reload saved questions</button>}
      {notice && <p role="status" className="mt-3 text-sm text-success">{notice}</p>}
    </section>
  );
}
