/** Países LATAM soportados. El piloto es Argentina (solo Mercado Pago en el MVP). */
export const COUNTRIES = {
  AR: { name: "Argentina", currency: "ARS", timezone: "America/Argentina/Buenos_Aires" },
  MX: { name: "México", currency: "MXN", timezone: "America/Mexico_City" },
  BR: { name: "Brasil", currency: "BRL", timezone: "America/Sao_Paulo" },
  CO: { name: "Colombia", currency: "COP", timezone: "America/Bogota" },
  CL: { name: "Chile", currency: "CLP", timezone: "America/Santiago" },
  UY: { name: "Uruguay", currency: "UYU", timezone: "America/Montevideo" },
  PE: { name: "Perú", currency: "PEN", timezone: "America/Lima" },
} as const;

export type CountryCode = keyof typeof COUNTRIES;

export function isCountry(code: string): code is CountryCode {
  return code in COUNTRIES;
}
