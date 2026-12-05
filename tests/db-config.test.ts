import { describe, test, expect } from "vitest";
import { createDb } from "../lib/db";
import { inMemoryTokens } from "../lib/db/in-memory-tokens";

describe("db provider selection", () => {
  test("uses the in-memory mock store outside the Cloudflare Workers runtime", () => {
    const db = createDb();
    expect(db.tokens).toBe(inMemoryTokens);
  });
});