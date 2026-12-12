import Link from "next/link";

export default function Home() {
  return (
    <main>
      <h1>Lokigi3</h1>
      <p>
        Respondé tus reseñas de Google en segundos, enterate al instante de una reseña mala y
        recibí cada mes qué mejorar frente a tu competencia.
      </p>
      <Link className="button" href="/auditoria">
        Auditá gratis tu perfil de Google
      </Link>
      <p style={{ textAlign: "center" }}>
        <Link href="/login">Entrar o crear cuenta</Link>
      </p>
    </main>
  );
}
