import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeightRule, ImageRun, Packer, PageNumber, PageOrientation,
  Paragraph, ShadingType, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from "docx";
import { planejarLista, type PlanoLista } from "../listas-layout";
import type { DadosPdf } from "../pdf/listagem";

/**
 * Lista em documento editável do Word (.docx): mesmo conteúdo do PDF, com tabela que pode ser
 * editada à vontade (abre no Word, no LibreOffice e no Google Docs).
 */
const RECURSOS = path.join(process.cwd(), "src/lib/pdf/recursos");
const COR = { bordo: "852E34", grafite: "4D4D4D", suave: "6B6E73", linha: "D5D7DA", fundo: "F0F1F2" };
const FONTE = "Arial"; // presente em qualquer computador; a Barlow não vem instalada no Word
const twip = (pontos: number) => Math.round(pontos * 20);

const borda = { style: BorderStyle.SINGLE, size: 4, color: COR.linha };
const bordas = { top: borda, bottom: borda, left: borda, right: borda };

function celula(texto: string, largura: number, fonte: number, folga: number, opcoes: { titulo?: boolean; suave?: boolean } = {}) {
  return new TableCell({
    width: { size: twip(largura), type: WidthType.DXA },
    borders: bordas,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 30, bottom: 30, left: twip(folga), right: twip(folga) },
    shading: opcoes.titulo ? { type: ShadingType.CLEAR, color: "auto", fill: COR.fundo } : undefined,
    children: [new Paragraph({
      children: [new TextRun({ text: texto, font: FONTE, size: Math.round(fonte * 2), bold: opcoes.titulo, color: opcoes.suave ? COR.suave : opcoes.titulo ? COR.grafite : undefined })],
    })],
  });
}

function tabela(rotulos: string[], linhas: string[][], assinatura: boolean, plano: PlanoLista) {
  const fonte = plano.fonte;
  const altura = plano.alturaMinimaLinha ? { value: twip(plano.alturaMinimaLinha), rule: HeightRule.ATLEAST } : undefined;
  const cabecalho = new TableRow({
    tableHeader: true,
    children: [
      celula("#", plano.larguraNumero, fonte, plano.folga, { titulo: true }),
      ...rotulos.map((r, i) => celula(r, plano.larguras[i], fonte, plano.folga, { titulo: true })),
      ...(assinatura ? [celula("Assinatura", plano.larguraAssinatura, fonte, plano.folga, { titulo: true })] : []),
    ],
  });
  const corpo = linhas.map((l, n) => new TableRow({
    cantSplit: true,
    height: altura,
    children: [
      celula(String(n + 1), plano.larguraNumero, fonte, plano.folga, { suave: true }),
      ...l.map((v, i) => celula(v, plano.larguras[i], fonte, plano.folga)),
      ...(assinatura ? [celula("", plano.larguraAssinatura, fonte, plano.folga)] : []),
    ],
  }));
  const larguras = [plano.larguraNumero, ...plano.larguras, ...(assinatura ? [plano.larguraAssinatura] : [])];
  return new Table({
    layout: TableLayoutType.FIXED,
    width: { size: twip(larguras.reduce((a, b) => a + b, 0)), type: WidthType.DXA },
    columnWidths: larguras.map(twip),
    rows: [cabecalho, ...corpo],
  });
}

export async function gerarWordListagem({ titulo, descricaoFiltros, colunas, linhas, assinatura = false, grupos, geradoPor, geradoEm, comissao }: DadosPdf): Promise<Buffer> {
  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(geradoEm).replace(", ", " às ");
  const escudo = await readFile(path.join(RECURSOS, "escudo.png"));
  const rotulos = colunas.map((c) => c.rotulo);

  // Por turma: um título e uma tabela por turma; senão, uma tabela só
  const blocos: (Paragraph | Table)[] = [];
  const plano = planejarLista(rotulos, linhas, assinatura, linhas.length, "arial");
  const partes: { grupo?: string; linhas: string[][] }[] = [];
  if (grupos) {
    linhas.forEach((l, i) => {
      if (grupos[i] !== grupos[i - 1]) partes.push({ grupo: grupos[i], linhas: [] });
      partes[partes.length - 1].linhas.push(l);
    });
  } else partes.push({ linhas });
  for (const parte of partes) {
    if (parte.grupo) {
      blocos.push(new Paragraph({
        spacing: { before: 200, after: 80 },
        children: [new TextRun({ text: `${parte.grupo} (${parte.linhas.length})`, font: FONTE, size: 22, bold: true, color: COR.bordo })],
      }));
    }
    blocos.push(tabela(rotulos, parte.linhas, assinatura, plano));
  }
  if (comissao && comissao.linhas.length) {
    blocos.push(new Paragraph({
      spacing: { before: 320, after: 80 },
      children: [new TextRun({ text: `Comissão técnica (${comissao.linhas.length})`, font: FONTE, size: 24, bold: true, color: COR.bordo })],
    }));
    const rc = comissao.colunas.map((c) => c.rotulo);
    blocos.push(tabela(rc, comissao.linhas, assinatura, planejarLista(rc, comissao.linhas, assinatura, comissao.linhas.length, "arial", plano.paisagem ? "deitada" : "em_pe")));
  }

  const documento = new Document({
    creator: "Sistema Juventus Vôlei",
    title: titulo,
    styles: { default: { document: { run: { font: FONTE, size: 18 } } } },
    sections: [{
      properties: {
        page: {
          size: { orientation: plano.paisagem ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
          margin: { top: twip(32), bottom: twip(40), left: twip(32), right: twip(32), header: twip(16), footer: twip(16) },
        },
      },
      headers: {
        default: new Header({
          children: [
            new Paragraph({
              border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: COR.bordo, space: 6 } },
              children: [
                new ImageRun({ type: "png", data: escudo, transformation: { width: 40, height: 40 } }),
                new TextRun({ text: `  ${titulo}`, font: FONTE, size: 32, bold: true }),
              ],
            }),
            new Paragraph({
              spacing: { after: 120 },
              children: [new TextRun({
                text: `Juventus Vôlei · ${descricaoFiltros} · Total: ${linhas.length} ${linhas.length === 1 ? "atleta" : "atletas"}`,
                font: FONTE, size: 16, color: COR.suave,
              })],
            }),
          ],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.LEFT,
            children: [
              new TextRun({ text: `Gerado em ${quando} por ${geradoPor}. Documento com dados pessoais. Não compartilhe fora do clube. Página `, font: FONTE, size: 14, color: COR.suave }),
              new TextRun({ children: [PageNumber.CURRENT], font: FONTE, size: 14, color: COR.suave }),
              new TextRun({ text: " de ", font: FONTE, size: 14, color: COR.suave }),
              new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONTE, size: 14, color: COR.suave }),
            ],
          })],
        }),
      },
      children: blocos,
    }],
  });
  return Packer.toBuffer(documento);
}
