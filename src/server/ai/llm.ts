/**
 * Único punto de acceso a la IA (riesgo del doc de requisitos: si cambian las
 * condiciones del tier gratis de Gemini se cambia acá). Solo mandamos texto
 * público (reseñas); nunca teléfonos ni emails de clientes (RNF-PRI-02).
 */
export interface Llm {
  /** Devuelve JSON que cumple `schema` (formato OpenAPI que acepta Gemini). */
  json<T>(prompt: string, schema: Record<string, unknown>): Promise<T>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function createGemini(
  apiKey = process.env.GEMINI_API_KEY,
  model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
): Llm | null {
  if (!apiKey) return null;
  const key = apiKey;
  return {
    async json<T>(prompt: string, schema: Record<string, unknown>) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
          }),
          signal: AbortSignal.timeout(30_000),
        },
      );
      if (!res.ok) throw new LlmError(`Gemini ${res.status}`, res.status);
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new LlmError("Gemini devolvió JSON inválido", 502);
      }
    },
  };
}
