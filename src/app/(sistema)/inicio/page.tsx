import Link from "next/link";
import { menuDoPapel } from "@/lib/perfis";
import { criarClienteServidor } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/usuario";

/** O que cada área faz, para os cartões da tela inicial. */
const AREAS: Record<string, { descricao: string }> = {
  "/atletas": { descricao: "Busque pelo nome, número, CPF ou responsável e abra a ficha completa de cada atleta." },
  "/importar": { descricao: "Matrícula do ano: envie a planilha do formulário e o sistema cadastra ou atualiza todo mundo." },
  "/listas": { descricao: "Monte listas de transporte, inscrição ou chamada e baixe em PDF ou Word em segundos." },
  "/mensalidades": { descricao: "Painel do mês, relatório do banco, conferência dos boletos e pagamentos por Pix." },
  "/admin": { descricao: "Núcleos, turmas e preços, campos do cadastro, comissão técnica, usuários e listas geradas." },
};

function saudacao(): string {
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
}

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

/** Tela inicial: boas-vindas e atalhos para as áreas do perfil, com alguns números do dia. */
export default async function Inicio() {
  const usuario = await usuarioAtual();
  const papel = usuario.papel!;
  const supabase = await criarClienteServidor();
  const dinheiro = papel === "admin" || papel === "financeiro";
  const hoje = new Date().toISOString().slice(0, 10);

  const [ativas, atraso, conferir, pendencias, minhas] = await Promise.all([
    supabase.from("vw_atletas").select("id", { count: "exact", head: true }).eq("situacao", "ativa"),
    dinheiro
      ? supabase.from("cobrancas").select("id", { count: "exact", head: true }).eq("situacao", "em_aberto").lt("vencimento", hoje)
      : Promise.resolve({ count: null }),
    dinheiro
      ? supabase.from("boletos").select("id", { count: "exact", head: true }).eq("conciliacao", "a_conferir").eq("classificacao", "pago")
      : Promise.resolve({ count: null }),
    papel === "admin"
      ? supabase.from("importacao_pendencias").select("id", { count: "exact", head: true }).eq("resolvido", false)
      : Promise.resolve({ count: null }),
    papel === "treinador"
      ? supabase.from("turma_comissao").select("turma_id, comissao_tecnica!inner(perfil_id)", { count: "exact", head: true }).eq("comissao_tecnica.perfil_id", usuario.id)
      : Promise.resolve({ count: null }),
  ]);

  const numero: Record<string, { texto: string; alerta?: boolean } | null> = {
    "/atletas": ativas.count != null ? { texto: plural(ativas.count, "atleta com matrícula ativa", "atletas com matrícula ativa") } : null,
    "/importar": pendencias.count ? { texto: plural(pendencias.count, "linha com problema para corrigir", "linhas com problema para corrigir"), alerta: true } : { texto: "Nenhuma linha com problema" },
    "/listas": minhas.count != null ? { texto: minhas.count ? plural(minhas.count, "turma sua", "turmas suas") : "Todas as atletas" } : { texto: "Toda lista gerada fica registrada" },
    "/mensalidades": atraso.count != null
      ? { texto: [atraso.count ? plural(atraso.count, "mensalidade em atraso", "mensalidades em atraso") : "Nada em atraso", conferir.count ? plural(conferir.count, "boleto a conferir", "boletos a conferir") : null].filter(Boolean).join(" · "), alerta: Boolean(atraso.count || conferir.count) }
      : null,
    "/admin": null,
  };
  const primeiroNome = usuario.nome.split(" ")[0];

  return (
    <div className="inicio">
      <section className="inicio-boas-vindas">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/escudo-juventus-128.png" alt="" width={96} height={96} />
        <div>
          <p className="inicio-saudacao">{saudacao()}, {primeiroNome}</p>
          <h1>Juventus Vôlei</h1>
          <p className="inicio-texto">
            Cadastro das atletas, listas e mensalidades da escolinha, num só lugar. Escolha por onde começar.
          </p>
        </div>
      </section>

      <section className="inicio-cartoes" aria-label="Áreas do sistema">
        {menuDoPapel(papel).filter((item) => item.href !== "/inicio").map((item) => {
          const n = numero[item.href];
          return (
            <Link key={item.href} href={item.href} prefetch={false} className="inicio-cartao">
              <h2>{item.rotulo}</h2>
              <p>{AREAS[item.href]?.descricao}</p>
              {n && <span className={`inicio-numero${n.alerta ? " alerta" : ""}`}>{n.texto}</span>}
              <span className="inicio-abrir" aria-hidden="true">Abrir →</span>
            </Link>
          );
        })}
      </section>

      <p className="inicio-rodape fraco">
        Os dados aqui são de atletas, muitas delas menores de idade: use só para as atividades do clube e não compartilhe fora dele.
      </p>
    </div>
  );
}
