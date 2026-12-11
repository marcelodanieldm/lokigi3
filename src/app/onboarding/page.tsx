import { redirect } from "next/navigation";
import { COUNTRIES } from "@/lib/countries";
import { requireUser } from "@/lib/session";
import { listUserTenants } from "@/lib/tenants";
import { createBusiness } from "./actions";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  if ((await listUserTenants(user.id)).length > 0) redirect("/app");
  const { error } = await searchParams;

  return (
    <main>
      <h1>Contanos de tu negocio</h1>
      <p className="muted">
        Arrancás con 14 días gratis del plan Esencial. No te pedimos tarjeta.
      </p>
      <form action={createBusiness}>
        <label htmlFor="name">Nombre del negocio</label>
        <input id="name" name="name" required minLength={2} maxLength={120} />
        <label htmlFor="country">País</label>
        <select id="country" name="country" defaultValue="AR">
          {Object.entries(COUNTRIES).map(([code, c]) => (
            <option key={code} value={code}>
              {c.name}
            </option>
          ))}
        </select>
        {error && (
          <p className="error" role="alert">
            Revisá el nombre y el país.
          </p>
        )}
        <button type="submit">Empezar la prueba</button>
      </form>
    </main>
  );
}
