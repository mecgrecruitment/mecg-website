"use client";
import { useState, type FormEvent } from "react";
import type { SummaryRow } from "../../../lib/outreach/contract.ts";
import { Action, Dialog, Field, Submit, useDesk } from "./interface";

const batchFormat = "mecg-w27-packets-v1";
const orderLine = (r: SummaryRow) => ({ id: r.id, version: r.version, company: r.name, packet: r.packet });
function orderCopy(rows: SummaryRow[]) {
  const data = { format: batchFormat, companies: rows.map(orderLine) };
  const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.download = "packet-order.json";
  a.href = href;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1500);
}

// The JSON index links each file to the exact selection and revision. Every
// PDF still goes through the server's ownership, signature and text checks.
export async function packetForms(rows: SummaryRow[], files: File[]) {
  const named = new Map(files.map((f) => [f.name, f]));
  const index = named.get("packet-order.json");
  if (!index || index.size > 100000 || named.size !== files.length)
    throw Error("Select the generated packet order and one PDF and verification file per company.");
  const order = JSON.parse(await index.text());
  if (order?.format !== batchFormat || !Array.isArray(order.companies) || order.companies.length > 75)
    throw Error("Choose a valid packet order.");
  const used = new Set<string>();
  return Promise.all(
    rows.map(async (r) => {
      const match = order.companies.filter((v: { id?: string }) => v?.id === r.id);
      if (
        match.length !== 1 ||
        match[0].company !== r.name ||
        match[0].version !== r.version ||
        match[0].packet !== r.packet
      )
        throw Error("The order is missing or outdated for " + r.name + ". Download a new order.");
      const name = `MECG x ${r.name} - ${r.packet}.pdf`;
      const file = named.get(name),
        proof = named.get(name + ".json");
      if (used.has(name) || !file || !proof || proof.size > 8192 || file.size > 10 * 1024 * 1024)
        throw Error("Check the PDF and matching verification file for " + r.name + ".");
      used.add(name);
      const m = JSON.parse(await proof.text());
      if (m?.name !== name || m?.packet !== r.packet || m?.company !== r.name)
        throw Error("The verification file belongs to another packet.");
      const form = new FormData();
      form.set("id", r.id);
      form.set("version", String(r.version));
      form.set("kind", "packet");
      form.set("file", file);
      form.set("manifest", proof);
      return form;
    }),
  );
}

export function PacketBatch() {
  const { w, selected, uploadPackets, busy, offline, stale } = useDesk();
  const rows = w.rows.filter((r) => selected.has(r.id));
  const [error, setError] = useState(""),
    [saved, count] = useState(0),
    [reading, setReading] = useState(false);
  const disabled = busy || offline || stale || reading;
  const issue =
    w.actor.role === "pm"
      ? "Only a VP or admin can prepare packets."
      : !rows.length || rows.length !== selected.size || rows.length > 75
        ? "Select between one and 75 current companies."
        : rows.some(
              (r) => !r.packet || r.stage !== "Review" || r.enrollment || ["X", "Community"].includes(r.tier),
            )
          ? "Choose companies in Review with a packet selected and no active enrollment."
          : new Set(rows.map((r) => [r.name.toLowerCase(), r.packet].join("|"))).size !== rows.length
            ? "Resolve companies with the same packet filename first."
            : "";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (disabled || issue) return;
    const input = e.currentTarget.elements.namedItem("files") as HTMLInputElement;
    setError("");
    setReading(true);
    count(0);
    try {
      const forms = await packetForms(rows, [...(input.files ?? [])]);
      await uploadPackets(forms, count);
    } catch (err) {
      setError(
        err instanceof SyntaxError
          ? "The packet order or a verification file is not valid JSON."
          : err instanceof Error
            ? err.message
            : "Check the selected files.",
      );
    } finally {
      setReading(false);
    }
  }
  return (
    <Dialog title="Prepare packets">
      {issue ? (
        <p className="ow-warning">{issue}</p>
      ) : (
        <div className="ow-stack">
          <p>
            Check the packet for each of the {rows.length} selected companies. The order contains company
            names, packet choices and record versions. It excludes contacts.
          </p>
          <ul className="ow-list ow-scroll">
            {rows.map((r) => (
              <li key={r.id}>
                <strong>{r.name}</strong> · {r.packet}
              </li>
            ))}
          </ul>
          <div className="ow-actions">
            <Action disabled={disabled} onClick={() => orderCopy(rows)}>
              Download packet order
            </Action>
          </div>
          <p>
            Run the private packet builder with the approved decks. Inspect every slide before attaching the
            files.
          </p>
          <form className="ow-stack" onSubmit={submit}>
            <Field
              label="Generated packet files"
              hint="Select packet-order.json and each PDF with its matching .pdf.json file."
            >
              <input name="files" type="file" multiple required disabled={disabled} accept=".json,.pdf" />
            </Field>
            {error && (
              <p role="alert" className="ow-warning">
                {error}
              </p>
            )}
            {(reading || saved > 0) && (
              <p role="status">
                {saved} of {rows.length} saved
              </p>
            )}
            <Submit disabled={disabled}>Verify and attach packets</Submit>
          </form>
          <small>
            Each upload is recorded separately. Every company still requires its own preview and approval.
          </small>
        </div>
      )}
    </Dialog>
  );
}
