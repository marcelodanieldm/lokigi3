import { requireTenant } from "@/lib/session";

export const dynamic = "force-dynamic";

const STATUS_LABEL = { trial: "Prueba", activo: "Activo", moroso: "Pago pendiente", baja: "Baja" };

export default async function Dashboard() {
  const { user, tenant } = await requireTenant();
  const daysLeft = tenant.trialUntil
    ? Math.max(0, Math.ceil((tenant.trialUntil.getTime() - Date.now()) / 86_400_000))
    : null;

  return (
    <main>
      <h1>{tenant.name}</h1>
      <p className="muted">Hola, {user.name || user.email}.</p>
      <div className="card">
        <strong>Estado:</strong> {STATUS_LABEL[tenant.status]}
        {tenant.status === "trial" && daysLeft !== null && <> · te quedan {daysLeft} días de prueba</>}
      </div>
      <div className="card">
        <strong>Próximo paso:</strong> conectar tu perfil de Google Business. (Llega en el próximo
        cambio.)
      </div>
    </main>
  );
}
