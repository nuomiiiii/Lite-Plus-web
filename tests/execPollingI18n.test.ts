import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const execSource = readFileSync("src/pages/admin/exec.tsx", "utf8");
const locales = ["en", "ja_JP", "zh_CN", "zh_TW"].map((name) => ({
  name,
  data: JSON.parse(readFileSync(`src/i18n/locales/${name}.json`, "utf8")),
}));

test("remote exec uses distinct pollingPaused and pollingInterrupted keys instead of pollingTimeout", () => {
  assert.doesNotMatch(execSource, /exec\.pollingTimeout/);
  assert.match(execSource, /t\("exec\.pollingPaused"/);
  assert.match(execSource, /t\("exec\.pollingInterrupted"/);
});

test("remote exec polling i18n keys exist in all locales and differ from timeout wording", () => {
  for (const { name, data } of locales) {
    const paused = data.exec?.pollingPaused;
    const interrupted = data.exec?.pollingInterrupted;
    const timeout = data.exec?.pollingTimeout;
    assert.equal(typeof paused, "string", `missing exec.pollingPaused in ${name}`);
    assert.ok(paused.length > 0, `empty exec.pollingPaused in ${name}`);
    assert.notEqual(paused, timeout, `exec.pollingPaused must differ from pollingTimeout in ${name}`);

    assert.equal(typeof interrupted, "string", `missing exec.pollingInterrupted in ${name}`);
    assert.ok(interrupted.length > 0, `empty exec.pollingInterrupted in ${name}`);
    assert.notEqual(interrupted, timeout, `exec.pollingInterrupted must differ from pollingTimeout in ${name}`);
  }
});
