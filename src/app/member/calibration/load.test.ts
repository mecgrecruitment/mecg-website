import assert from "node:assert/strict";
import test from "node:test";
import { loadCalibrationStates } from "./load";

test("unrelated calibration failures remain visible", async () => {
  const client = {
    async rpc() {
      return { data: null, error: { code: "42501", message: "forbidden" } };
    },
  };

  await assert.rejects(loadCalibrationStates(client, "cycle-1"), /forbidden/);
});
