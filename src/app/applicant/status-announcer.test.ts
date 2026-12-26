import assert from "node:assert/strict";
import test from "node:test";
import { createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import StatusAnnouncer, { useStatusAnnouncement } from "./status-announcer";

test("the first status is silent and a later change is announced", () => {
  assert.equal(renderToStaticMarkup(createElement(StatusAnnouncer, { status: "Application submitted" })), '<p role="status" class="sr-only"></p>');

  // A render-phase update is the one way to change a prop without a DOM.
  function Refreshed() {
    const [status, setStatus] = useState("Application submitted");
    const message = useStatusAnnouncement(status);
    if (status === "Application submitted") setStatus("Application in review");
    return createElement("p", null, message);
  }
  assert.equal(renderToStaticMarkup(createElement(Refreshed)), "<p>Your application status changed: Application in review</p>");
});
