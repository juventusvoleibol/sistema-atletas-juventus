import Link from "next/link";

export function Marca() {
  return (
    <Link href="/atletas" className="marca" prefetch={false}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/escudo-juventus-128.png" alt="Escudo da Juventus" width={44} height={44} />
      <div>
        <strong>JUVENTUS</strong>
        <span>Escolinha de vôlei</span>
      </div>
    </Link>
  );
}
