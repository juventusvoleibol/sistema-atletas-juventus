import Link from "next/link";
import { menuDoPapel, NOMES_PAPEIS } from "@/lib/perfis";
import { criarClienteServidor } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/usuario";
import { sair } from "../../acesso-actions";

function saudacao(): string {
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
}

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

/** Tela inicial: escudo, saudação e um bloco por área. Só mostra um aviso quando há algo pendente. */
export default async function Inicio() {
  const usuario = await usuarioAtual();
  const papel = usuario.papel!;
  const supabase = await criarClienteServidor();
  const dinheiro = papel === "admin" || papel === "financeiro";
  const hoje = new Date().toISOString().slice(0, 10);

  const [atraso, conferir, pendencias] = await Promise.all([
    dinheiro
      ? supabase.from("cobrancas").select("id", { count: "exact", head: true }).eq("situacao", "em_aberto").lt("vencimento", hoje)
      : Promise.resolve({ count: 0 }),
    dinheiro
      ? supabase.from("boletos").select("id", { count: "exact", head: true }).eq("conciliacao", "a_conferir").eq("classificacao", "pago")
      : Promise.resolve({ count: 0 }),
    papel === "admin"
      ? supabase.from("importacao_pendencias").select("id", { count: "exact", head: true }).eq("resolvido", false)
      : Promise.resolve({ count: 0 }),
  ]);

  // só o que pede atenção aparece; o resto do bloco é só o nome da área
  const aviso: Record<string, string | null> = {
    "/importar": pendencias.count ? plural(pendencias.count, "linha para corrigir", "linhas para corrigir") : null,
    "/mensalidades": conferir.count ? plural(conferir.count, "boleto a conferir", "boletos a conferir")
      : atraso.count ? plural(atraso.count, "mensalidade em atraso", "mensalidades em atraso") : null,
  };

  // frase curta e cor de destaque de cada área
  const AREAS: Record<string, { frase: string; cor: string }> = {
    "/atletas": { frase: "Cadastro e fichas", cor: "verde" },
    "/importar": { frase: "Planilhas do formulário", cor: "grafite" },
    "/listas": { frase: "Listas em PDF e Word", cor: "bordo" },
    "/avaliacoes": { frase: "Em breve", cor: "grafite" },
    "/mensalidades": { frase: "Boletos, Pix e painel", cor: "verde" },
    "/admin": { frase: "Núcleos, usuários e mais", cor: "grafite" },
  };
  const areas = menuDoPapel(papel).filter((item) => item.href !== "/inicio");

  return (
    <div className="inicio">
      <section className="inicio-heroi">
        <header className="inicio-topo">
          <span>{usuario.nome} · {NOMES_PAPEIS[papel]}</span>
          <form action={sair}><button className="link">Sair</button></form>
        </header>
        <div className="inicio-heroi-conteudo">
          <div className="inicio-escudo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/escudo-juventus-128.png" alt="Escudo da Juventus" width={92} height={92} />
          </div>
          <p className="inicio-saudacao">{saudacao()}, {usuario.nome.split(" ")[0]}</p>
          <h1>Juventus Vôlei</h1>
        </div>
      </section>

      <nav className="inicio-blocos" aria-label="Áreas do sistema">
        {areas.map((item, i) => (
          <Link key={item.href} href={item.href} prefetch={false} className={`inicio-bloco cor-${AREAS[item.href]?.cor ?? "verde"}`}
            style={{ animationDelay: `${120 + i * 70}ms` }}>
            <span className="inicio-bloco-nome">{item.rotulo}</span>
            <span className="inicio-bloco-frase">{AREAS[item.href]?.frase}</span>
            {aviso[item.href] && <span className="inicio-bloco-aviso">{aviso[item.href]}</span>}
            <span className="inicio-bloco-seta" aria-hidden="true">→</span>
          </Link>
        ))}
      </nav>

      <p className="inicio-rodape">Juventus Vôlei · Teutônia, RS</p>
    </div>
  );
}
