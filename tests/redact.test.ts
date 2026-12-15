/** Nada de datos personales al tier gratis de Gemini. */
import { describe, expect, it } from "vitest";
import { maskBusinessData, redactPII, reviewerFromSubject } from "@/server/ai/redact";

describe("datos personales fuera de la IA", () => {
  it("saca emails, teléfonos, links y nombres conocidos", () => {
    const t = "Ana López (ana.lopez@gmail.com, +54 9 11 5555-1234) dejó: https://g.co/x muy rico. ANA LÓPEZ volvería";
    const r = redactPII(t, ["Ana López"]);
    expect(r).not.toMatch(/ana|lópez|gmail|5555|g\.co/i);
    expect(r).toContain("[cliente]");
    expect(r).toContain("muy rico");
    expect(redactPII("Le doy 5 estrellas, 2 veces fui")).toBe("Le doy 5 estrellas, 2 veces fui");
  });

  it("el nombre del autor sale del asunto del aviso de Google", () => {
    expect(reviewerFromSubject("Ana dejó una reseña de Parrilla Don Tito")).toBe("Ana");
    expect(reviewerFromSubject("Fwd: Juan Pérez left a review for Café")).toBe("Juan Pérez");
    expect(reviewerFromSubject("Maria deixou uma avaliação")).toBe("Maria");
    expect(reviewerFromSubject("Tu resumen mensual")).toBeNull();
  });

  it("los datos de contacto del negocio viajan como marcas y se restauran", () => {
    const { masked, restore } = maskBusinessData("Firmá como Tito y ofrecé escribir a hola@tito.com o al 11 4444-5555");
    expect(masked).not.toMatch(/tito\.com|4444/);
    expect(restore("Escribinos a [DATO1] o llamá al [DATO2]. Tito")).toBe(
      "Escribinos a hola@tito.com o llamá al 11 4444-5555. Tito",
    );
  });
});
