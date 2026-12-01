import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";

import {
  MAX_SERVER_INSTRUCTIONS,
  capText,
  composePrompt,
  readModuleText,
} from "../../server/apis/v2/services/ai/mcp/modulePrompt.ts";

const PREFACE = "The routing service's own description follows.";

describe("composePrompt", () => {
  test("puts the module's rules, the preface and the server's text in that order", () => {
    const prompt = composePrompt({
      name: "routing",
      modulePrompt: "Routing:\n- Rule.",
      serverInstructions: "  Covers the area.  ",
    });
    assert.equal(prompt, `Routing:\n- Rule.\n\n${PREFACE}\n\nCovers the area.`);
  });

  test("is only the module's rules without server instructions", () => {
    for (const serverInstructions of [null, "  "]) {
      assert.equal(
        composePrompt({
          name: "routing",
          modulePrompt: "Rules.",
          serverInstructions,
        }),
        "Rules."
      );
    }
  });

  test("is only the server's text without module rules", () => {
    assert.equal(
      composePrompt({
        name: "routing",
        modulePrompt: null,
        serverInstructions: "Text.",
      }),
      `${PREFACE}\n\nText.`
    );
    assert.equal(
      composePrompt({
        name: "routing",
        modulePrompt: null,
        serverInstructions: null,
      }),
      ""
    );
  });

  test("cuts long server instructions at a sentence", () => {
    const sentence = "This sentence is about routing. ";
    const long = sentence.repeat(
      Math.ceil((MAX_SERVER_INSTRUCTIONS * 2) / sentence.length)
    );
    const prompt = composePrompt({
      name: "routing",
      modulePrompt: "Rules.",
      serverInstructions: long,
    });
    const server = prompt.slice(prompt.indexOf(PREFACE)).split("\n\n")[1];
    assert.ok(server.length <= MAX_SERVER_INSTRUCTIONS);
    assert.ok(server.length > MAX_SERVER_INSTRUCTIONS - sentence.length);
    assert.ok(server.endsWith("routing."));
  });
});

describe("capText", () => {
  test("keeps a text that fits", () => {
    assert.equal(capText("Short. Text.", 100), "Short. Text.");
  });

  test("cuts at the limit when there is no sentence end", () => {
    assert.equal(capText("abcdefghij", 4), "abcd");
  });
});

describe("readModuleText", () => {
  let dir: string;

  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "hajk-ai-module-"));
  });

  after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("reads and trims prompt.md and unavailable.md", () => {
    fs.writeFileSync(path.join(dir, "prompt.md"), "\nRules.\n\n");
    fs.writeFileSync(path.join(dir, "unavailable.md"), "Down.\n");
    fs.writeFileSync(path.join(dir, "prompt.client.md"), "Hidden rules.\n");
    assert.deepEqual(readModuleText(dir), {
      prompt: "Rules.",
      clientPrompt: "Hidden rules.",
      unavailable: "Down.",
    });
  });

  test("gives null for missing or empty files", () => {
    fs.rmSync(path.join(dir, "prompt.md"));
    fs.rmSync(path.join(dir, "prompt.client.md"));
    fs.writeFileSync(path.join(dir, "unavailable.md"), "  \n");
    const none = { prompt: null, clientPrompt: null, unavailable: null };
    assert.deepEqual(readModuleText(dir), none);
    assert.deepEqual(readModuleText(path.join(dir, "missing")), none);
  });
});
