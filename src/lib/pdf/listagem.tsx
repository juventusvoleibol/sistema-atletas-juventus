import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { Coluna } from "../listas";
import { planejarLista, type PlanoLista } from "../listas-layout";

// Fontes e escudo ficam junto do código (src/lib/pdf/recursos) para irem com o servidor na Vercel
const RECURSOS = path.join(process.cwd(), "src/lib/pdf/recursos");
let fontesProntas = false;
function registrarFontes() {
  if (fontesProntas) return;
  Font.register({
    family: "Barlow",
    fonts: [
      { src: path.join(RECURSOS, "barlow-latin-400-normal.woff"), fontWeight: 400 },
      { src: path.join(RECURSOS, "barlow-latin-600-normal.woff"), fontWeight: 600 },
    ],
  });
  Font.register({ family: "Barlow Condensed", src: path.join(RECURSOS, "barlow-condensed-latin-600-normal.woff"), fontWeight: 600 });
  fontesProntas = true;
}

// Palavras não são quebradas (um CPF ou e-mail cortado com hífen ficaria errado). Só no último
// recurso, com muitíssimas colunas, palavras longas podem quebrar para não ficar nada sobreposto.
function quebraDePalavras(quebrar: boolean) {
  Font.registerHyphenationCallback((palavra) => (quebrar && palavra.length > 14 ? palavra.split("") : [palavra]));
}

const COR = { bordo: "#852E34", grafite: "#4D4D4D", suave: "#6B6E73", linha: "#E1E2E4", fundo: "#F5F6F7", zebra: "#FAFAFA" };

const estilos = StyleSheet.create({
  pagina: { fontFamily: "Barlow", fontSize: 9, color: "#26282B", paddingTop: 32, paddingBottom: 48, paddingHorizontal: 32 },
  cabecalho: { flexDirection: "row", alignItems: "center", borderBottomWidth: 2, borderBottomColor: COR.bordo, paddingBottom: 10, marginBottom: 12 },
  escudo: { width: 42, height: 42, marginRight: 12 },
  titulo: { fontFamily: "Barlow Condensed", fontWeight: 600, fontSize: 20 },
  subtitulo: { color: COR.suave, fontSize: 9, marginTop: 2 },
  linhaTabela: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: COR.linha },
  celulaCabecalho: { fontWeight: 600, color: COR.grafite, backgroundColor: COR.fundo, paddingVertical: 5, paddingHorizontal: 4 },
  grupo: { fontFamily: "Barlow Condensed", fontWeight: 600, fontSize: 11, color: COR.bordo, paddingTop: 8, paddingBottom: 3 },
  rodape: { position: "absolute", bottom: 20, left: 32, right: 32, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: COR.suave, borderTopWidth: 0.5, borderTopColor: COR.linha, paddingTop: 5 },
});

export type DadosPdf = {
  titulo: string;
  descricaoFiltros: string;
  colunas: Coluna[];
  linhas: string[][];
  /** coluna em branco no fim, com espaço para assinar */
  assinatura?: boolean;
  /** Quando a ordem é por turma: o grupo (núcleo · turma) de cada linha, para os títulos de grupo */
  grupos?: string[];
  geradoPor: string;
  geradoEm: Date;
  /** Bloco separado no fim: comissão técnica (nome sempre, mais os campos escolhidos) */
  comissao?: { colunas: { chave: string; rotulo: string }[]; linhas: string[][] };
};

/** Tabela com as larguras e a letra do plano (cabeçalho repetido em cada página). */
function Tabela({ plano, rotulos, linhas, grupos, assinatura, cabecalhoFixo }: {
  plano: PlanoLista; rotulos: string[]; linhas: string[][]; grupos?: string[]; assinatura: boolean; cabecalhoFixo: boolean;
}) {
  const celula = { paddingVertical: plano.fonte >= 8 ? 4 : 2.5, paddingHorizontal: plano.folga, fontSize: plano.fonte };
  const titulo = { ...celula, paddingVertical: celula.paddingVertical + 1 };
  const alturaLinha = plano.alturaMinimaLinha ? { minHeight: plano.alturaMinimaLinha } : {};
  return (
    <>
      <View style={estilos.linhaTabela} fixed={cabecalhoFixo}>
        <Text style={[estilos.celulaCabecalho, titulo, { width: plano.larguraNumero }]}>#</Text>
        {rotulos.map((r, i) => <Text key={i} style={[estilos.celulaCabecalho, titulo, { width: plano.larguras[i] }]}>{r}</Text>)}
        {assinatura && <Text style={[estilos.celulaCabecalho, titulo, { width: plano.larguraAssinatura }]}>Assinatura</Text>}
      </View>
      {linhas.map((l, n) => (
        <View key={n} wrap={false}>
          {grupos && grupos[n] !== grupos[n - 1] && (
            <Text style={estilos.grupo}>{grupos[n]} ({grupos.filter((g) => g === grupos[n]).length})</Text>
          )}
          <View style={[estilos.linhaTabela, alturaLinha, n % 2 && !assinatura ? { backgroundColor: COR.zebra } : {}]}>
            <Text style={[celula, { width: plano.larguraNumero, color: COR.suave }]}>{n + 1}</Text>
            {l.map((v, i) => <Text key={i} style={[celula, { width: plano.larguras[i] }]}>{v}</Text>)}
            {assinatura && (
              <View style={{ width: plano.larguraAssinatura, borderLeftWidth: 0.5, borderLeftColor: COR.linha }} />
            )}
          </View>
        </View>
      ))}
    </>
  );
}

function Listagem({ titulo, descricaoFiltros, colunas, linhas, assinatura = false, grupos, geradoPor, geradoEm, comissao }: DadosPdf) {
  const rotulos = colunas.map((c) => c.rotulo);
  const plano = planejarLista(rotulos, linhas, assinatura);
  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(geradoEm).replace(", ", " às ");
  // a comissão técnica usa a mesma página: cabe na largura dela
  const planoComissao = comissao && comissao.linhas.length
    ? planejarLista(comissao.colunas.map((c) => c.rotulo), comissao.linhas, assinatura, comissao.linhas.length, "barlow", plano.paisagem ? "deitada" : "em_pe")
    : null;
  quebraDePalavras(plano.quebrarPalavras);

  return (
    <Document title={titulo} author="Juventus Vôlei" creator="Sistema Juventus Vôlei" language="pt-BR">
      <Page size="A4" orientation={plano.paisagem ? "landscape" : "portrait"} style={estilos.pagina}>
        <View style={estilos.cabecalho} fixed>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image src={path.join(RECURSOS, "escudo.png")} style={estilos.escudo} />
          <View>
            <Text style={estilos.titulo}>{titulo}</Text>
            <Text style={estilos.subtitulo}>
              Juventus Vôlei · {descricaoFiltros} · Total: {linhas.length} {linhas.length === 1 ? "atleta" : "atletas"}
            </Text>
          </View>
        </View>

        <Tabela plano={plano} rotulos={rotulos} linhas={linhas} grupos={grupos} assinatura={assinatura} cabecalhoFixo />

        {comissao && planoComissao && (
          <View wrap={false} style={{ marginTop: 16 }}>
            <Text style={[estilos.grupo, { fontSize: 13, paddingBottom: 4 }]}>Comissão técnica ({comissao.linhas.length})</Text>
            <Tabela plano={planoComissao} rotulos={comissao.colunas.map((c) => c.rotulo)} linhas={comissao.linhas} assinatura={assinatura} cabecalhoFixo={false} />
          </View>
        )}

        <View style={estilos.rodape} fixed>
          <Text>Gerado em {quando} por {geradoPor}. Documento com dados pessoais. Não compartilhe fora do clube.</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function gerarPdfListagem(dados: DadosPdf): Promise<Buffer> {
  registrarFontes();
  return renderToBuffer(<Listagem {...dados} />);
}
