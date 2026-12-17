import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error script .mjs sin tipos
import { generarCompose, LIMITE_HOSTINGER } from "../scripts/landing-compose.mjs";

const archivos: Record<string, string> = generarCompose();

describe("compose de la landing", () => {
  it("están al día con deploy/landing/site", () => {
    for (const [nombre, contenido] of Object.entries(archivos)) {
      const actual = readFileSync(new URL(`../deploy/landing/${nombre}`, import.meta.url), "utf8");
      expect(actual, nombre).toBe(contenido);
    }
  });

  it("cada uno entra en el límite de la API de Docker de Hostinger", () => {
    for (const [nombre, contenido] of Object.entries(archivos)) {
      expect(contenido.length, nombre).toBeLessThanOrEqual(LIMITE_HOSTINGER);
    }
  });
});
