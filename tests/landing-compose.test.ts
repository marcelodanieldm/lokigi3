import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error script .mjs sin tipos
import { generarCompose } from "../scripts/landing-compose.mjs";

describe("compose de la landing", () => {
  it("está al día con deploy/landing/site", () => {
    const actual = readFileSync(new URL("../deploy/landing/docker-compose.yml", import.meta.url), "utf8");
    expect(actual).toBe(generarCompose());
  });

  it("entra en un solo argumento de sh -c (límite de 128 KB de Linux)", () => {
    expect(Buffer.byteLength(generarCompose())).toBeLessThan(120_000);
  });
});
