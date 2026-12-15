/**
 * Los términos del tier gratis de Gemini piden no enviarle datos personales. Antes de cada
 * llamada se sacan emails, teléfonos y links, y los nombres conocidos (por ejemplo, quien
 * escribió la reseña) se reemplazan por una etiqueta.
 */
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const URL_RE = /\bhttps?:\/\/\S+/gi;
const PHONE = /\+?\d[\d\s().-]{6,}\d/g;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function redactPII(text: string, names: (string | null | undefined)[] = []): string {
  let out = text.replace(URL_RE, "[link]").replace(EMAIL, "[email]").replace(PHONE, "[teléfono]");
  for (const n of names) {
    const name = n?.trim();
    if (name && name.length >= 2) out = out.replace(new RegExp(escapeRe(name), "gi"), "[cliente]");
  }
  return out;
}

/**
 * Para textos del propio negocio (sus indicaciones de tono): cambia emails, teléfonos y links por
 * marcas [DATO1], [DATO2]… y devuelve cómo restaurarlos en la respuesta de la IA.
 */
export function maskBusinessData(text: string) {
  const values: string[] = [];
  const masked = text.replace(new RegExp(`${URL_RE.source}|${EMAIL.source}|${PHONE.source}`, "gi"), (m) => {
    values.push(m);
    return `[DATO${values.length}]`;
  });
  const restore = (s: string) => s.replace(/\[DATO(\d+)\]/g, (m, i) => values[Number(i) - 1] ?? m);
  return { masked, restore };
}

/** Nombre de quien dejó la reseña, desde el asunto del aviso de Google (sin IA). */
export function reviewerFromSubject(subject: string): string | null {
  const m =
    /^(?:re:\s*|fwd?:\s*|rv:\s*)*(.+?)\s+(?:dejó|ha dejado|escribió|publicó|left|wrote|deixou|escreveu)\s+(?:una|un|a|uma)\s+(?:nueva\s+|new\s+|nova\s+)?(?:reseña|opinión|review|avaliação)/i.exec(
      subject.trim(),
    );
  const name = m?.[1]?.trim();
  return name && name.length <= 100 ? name : null;
}
