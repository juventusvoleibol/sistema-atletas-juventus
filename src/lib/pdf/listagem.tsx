import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { Coluna } from "../listas";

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
  Font.registerHyphenationCallback((palavra) => [palavra]); // não quebrar palavras com hífen
  fontesProntas = true;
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
  celula: { paddingVertical: 4, paddingHorizontal: 4 },
  grupo: { fontFamily: "Barlow Condensed", fontWeight: 600, fontSize: 11, color: COR.bordo, paddingTop: 8, paddingBottom: 3 },
  rodape: { position: "absolute", bottom: 20, left: 32, right: 32, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: COR.suave, borderTopWidth: 0.5, borderTopColor: COR.linha, paddingTop: 5 },
});

/** Largura relativa de cada coluna (nomes e endereço mais largos). */
function peso(chave: string): number {
  if (chave === "nome" || chave === "endereco") return 3;
  if (/\.(nome|email)$/.test(chave) || chave === "escola" || chave === "turma" || chave === "nucleo") return 2.2;
  if (/cpf|celular/.test(chave)) return 2.1;
  if (/data_/.test(chave)) return 1.6;
  if (chave === "idade" || chave === "altura") return 0.8;
  return 1.4;
}

export type DadosPdf = {
  titulo: string;
  descricaoFiltros: string;
  colunas: Coluna[];
  linhas: string[][];
  paisagem: boolean;
  /** Quando a ordem é por turma: o grupo (núcleo · turma) de cada linha, para os títulos de grupo */
  grupos?: string[];
  geradoPor: string;
  geradoEm: Date;
};

function Listagem({ titulo, descricaoFiltros, colunas, linhas, paisagem, grupos, geradoPor, geradoEm }: DadosPdf) {
  const pesos = colunas.map((c) => peso(c.chave));
  const total = pesos.reduce((a, b) => a + b, 0) + 0.6;
  const largura = (p: number) => `${(p / total) * 100}%`;
  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(geradoEm).replace(", ", " às ");

  return (
    <Document title={titulo} author="Juventus Vôlei" creator="Sistema Juventus Vôlei" language="pt-BR">
      <Page size="A4" orientation={paisagem ? "landscape" : "portrait"} style={estilos.pagina}>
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

        <View style={estilos.linhaTabela} fixed>
          <Text style={[estilos.celulaCabecalho, { width: largura(0.6) }]}>#</Text>
          {colunas.map((c, i) => (
            <Text key={c.chave} style={[estilos.celulaCabecalho, { width: largura(pesos[i]) }]}>{c.rotulo}</Text>
          ))}
        </View>
        {linhas.map((l, n) => (
          <View key={n} wrap={false}>
            {grupos && grupos[n] !== grupos[n - 1] && (
              <Text style={estilos.grupo}>{grupos[n]} ({grupos.filter((g) => g === grupos[n]).length})</Text>
            )}
            <View style={[estilos.linhaTabela, n % 2 ? { backgroundColor: COR.zebra } : {}]}>
              <Text style={[estilos.celula, { width: largura(0.6), color: COR.suave }]}>{n + 1}</Text>
              {l.map((v, i) => (
                <Text key={i} style={[estilos.celula, { width: largura(pesos[i]) }]}>{v}</Text>
              ))}
            </View>
          </View>
        ))}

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
