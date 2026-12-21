import { FormAcao } from "@/components/FormAcao";
import { descreverMeses, MESES_CURTOS } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { criarTemporada, salvarTemporada } from "../actions";

/** Aba "Temporadas": meses cobrados e dia de vencimento de cada ano; criar a próxima temporada. */
export default async function Temporadas() {
  await exigirPapel(["admin"]);
  const supabase = await criarClienteServidor();
  const { data: temporadas } = await supabase.from("temporadas").select("ano, meses_cobrados, dia_vencimento").order("ano", { ascending: false });
  const ultima = temporadas?.[0]?.ano as number | undefined;
  const proxima = (ultima ?? new Date().getFullYear()) + 1;

  return (
    <>
      <p className="fraco" style={{ marginTop: 0 }}>
        A temporada vira em janeiro. Cada temporada tem seus preços (em “Núcleos e preços”), os meses em que há mensalidade e o dia de vencimento dos boletos.
      </p>
      {(temporadas ?? []).map((t) => (
        <div className="bloco" key={t.ano}>
          <h2>Temporada {t.ano}</h2>
          <p className="fraco" style={{ marginTop: -6 }}>
            Cobra de {descreverMeses(t.meses_cobrados as number[])}, com vencimento no dia {t.dia_vencimento}.
          </p>
          <FormAcao acao={salvarTemporada} rotulo={`Salvar temporada ${t.ano}`}>
            <input type="hidden" name="ano" value={t.ano} />
            <p className="legenda-campos">Meses cobrados</p>
            <div className="checks">
              {MESES_CURTOS.map((m, i) => (
                <label key={m}>
                  <input type="checkbox" name="meses" value={i + 1} defaultChecked={(t.meses_cobrados as number[]).includes(i + 1)} /> {m}
                </label>
              ))}
            </div>
            <div className="campos">
              <div className="campo">
                <label htmlFor={`dia_${t.ano}`}>Dia de vencimento</label>
                <input id={`dia_${t.ano}`} name="dia_vencimento" inputMode="numeric" defaultValue={t.dia_vencimento} />
              </div>
            </div>
          </FormAcao>
        </div>
      ))}

      <div className="bloco">
        <h2>Nova temporada</h2>
        <FormAcao acao={criarTemporada} rotulo="Criar temporada" limparAoSalvar>
          <div className="campos">
            <div className="campo">
              <label htmlFor="novo_ano">Ano</label>
              <input id="novo_ano" name="ano" inputMode="numeric" defaultValue={proxima} />
            </div>
            {ultima && (
              <div className="campo l2">
                <label htmlFor="copiar_de">Preços iniciais</label>
                <select id="copiar_de" name="copiar_de" defaultValue={ultima}>
                  <option value={ultima}>Copiar os preços de {ultima} (depois é só ajustar)</option>
                  <option value="">Começar com todos “a definir”</option>
                </select>
              </div>
            )}
          </div>
          <p className="fraco" style={{ marginTop: 0 }}>Os meses cobrados e o dia de vencimento vêm da temporada anterior e podem ser mudados depois.</p>
        </FormAcao>
      </div>
    </>
  );
}
