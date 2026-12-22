// Gera o relatório FICTÍCIO do Sicoob ("Títulos por Período – Liquidação e baixa") em planilha, CSV e PDF,
// no layout descrito no CLAUDE.md (9.2 e 9.3), com sacados que casam com as atletas fictícias do seed.
// Rodar na pasta do projeto: node scripts/gerar-relatorio-ficticio.mjs
import writeExcelFile from "write-excel-file/node";
import { writeFileSync } from "node:fs";
import React from "react";
import { Document, Font, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
Font.registerHyphenationCallback((palavra) => [palavra]); // o relatório real não hifeniza

const h = React.createElement;
const PASTA = "testes/ficticios";

// [sacado, nosso número, seu número, valor, dt liquid/baixa, dt crédito, mora, desc, acresc, vencimento, cobrado]
const GRUPOS_1 = [
  ["58 - LIQUIDAÇÃO - VIA COMPENSAÇÃO", [
    ["CRISTIANE / LAURA SCHNEIDER", "701-1", "VOLEIBOL-02", "135,00", "08/02/2027", "09/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
    ["MARIA / ANA SILVA", "702-0", "VOLEIBOL-02", "185,00", "05/02/2027", "08/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "185,00"],
    ["NEIVA / BRUNO E CARLA", "703-8", "VOLEIBOL-02", "290,00", "09/02/2027", "10/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "290,00"],
    ["PAULO / ISADORA WEBER", "704-6", "VOLEIBOL-01", "135,00", "03/02/2027", "04/02/2027", "2,70", "0,00", "0,00", "10/01/2027", "137,70"],
    ["CLAUDIO /BIANCA M. FONTANA", "705-4", "VOLEIBOL-02", "185,00", "10/02/2027", "11/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "185,00"],
    ["CAROLINA WAGNER", "706-2", "VOLEIBOL-02", "135,00", "06/02/2027", "09/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
    ["VERA - LIA KRAUSE", "707-0", "VOLEIBOL-02", "85,50", "07/02/2027", "08/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "85,50"],
    ["ROSANE / SOFIA MALLMAN", "708-9", "VOLEIBOL-02", "135,00", "04/02/2027", "05/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
    ["FERNANDA / CLARA HAUSCHILD", "711-9", "VOLEIBOL-02", "95,00", "05/02/2027", "08/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "95,00"],
    ["ROBERTO / HELOISA PETRY", "712-7", "VOLEIBOL-02", "185,00", "08/02/2027", "09/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "185,00"],
    ["MONICA / RAFAELA DIETRICH", "713-5", "VOLEIBOL-02", "125,00", "09/02/2027", "10/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "125,00"],
    ["TATIANE - LIVIA FROHLICH", "714-3", "VOLEIBOL-02", "125,00", "03/02/2027", "04/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "125,00"],
    ["PAULA / YASMIN S", "715-1", "VOLEIBOL-02", "125,00", "05/02/2027", "08/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "125,00"],
    ["RAFAEL / SOPHIA HOFFMANN", "716-0", "VOLEIBOL-02", "125,00", "10/02/2027", "11/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "125,00"],
    ["JAIR/ GIOVANA LERMEN", "717-8", "VOLEIBOL-02", "135,00", "08/02/2027", "09/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
    ["FABIO /BEATRIZ KICH", "718-6", "VOLEIBOL-02", "135,00", "06/02/2027", "08/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
    ["VIVIANE / GABRIELA E MARINA ARNT", "719-4", "VOLEIBOL-02", "190,00", "09/02/2027", "10/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "190,00"],
    ["VITOR / DAVI WERMANN", "720-8", "VOLEIBOL-02", "145,00", "04/02/2027", "05/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "145,00"],
    ["JULIANA / PEDRO SPOHR", "721-6", "VOLEIBOL-02", "95,00", "08/02/2027", "09/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "95,00"],
    ["CINTIA / ISABELA RITTER", "722-4", "VOLEIBOL-02", "135,00", "09/02/2027", "10/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
    ["IRMA / EMANUELLY LANG", "723-2", "VOLEIBOL-01", "185,00", "02/02/2027", "03/02/2027", "3,70", "0,00", "0,00", "10/01/2027", "188,70"],
    ["BIANCA HORN / CECILIA HORN", "724-0", "VOLEIBOL-02", "185,00", "05/02/2027", "08/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "185,00"],
    ["MARCIA / ANTONIA HECK", "725-9", "VOLEIBOL-02", "145,00", "10/02/2027", "11/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "145,00"],
    ["KELLY CRISTINA / MARIA EDUARDA SCHMITT DOS SANTOS", "726-7", "VOLEIBOL-02", "145,00", "08/02/2027", "09/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "145,00"],
  ]],
  ["68 - LIQUIDAÇÃO - DÉBITO EM CONTA", [
    ["GUSTAVO / LARA E ENZO DIEHL", "709-7", "VOLEIBOL-02", "240,00", "10/02/2027", "10/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "240,00"],
  ]],
  ["215 - LIQUIDAÇÃO COBRANÇA - INTERCREDIS", [
    ["MARTA / ANA JULIA KUNZ", "710-0", "VOLEIBOL-02", "135,00", "09/02/2027", "11/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
  ]],
  ["11 - BAIXA POR DECURSO DE PRAZO", [
    ["ELISA / VALENTINA BOHNEN", "690-3", "VOLEIBOL-01", "135,00", "12/02/2027", "", "0,00", "0,00", "0,00", "10/01/2027", "0,00"],
    ["SANDRA / ALICE GRAVE", "692-0", "VOLEIBOL-01", "185,00", "12/02/2027", "", "0,00", "0,00", "0,00", "10/01/2027", "0,00"],
    ["DENISE / CAROLINA WAGNER E FAMILIA", "693-8", "VOLEIBOL-01", "135,00", "12/02/2027", "", "0,00", "0,00", "0,00", "10/01/2027", "0,00"],
    ["RAQUEL / NATALIA BECKER", "691-1", "VOLEIBOL-01", "135,00", "12/02/2027", "", "0,00", "0,00", "0,00", "10/01/2027", "0,00"],
  ]],
  ["82 - BAIXA - PEDIDO CEDENTE", [
    ["TIAGO / MATEUS MORAES", "695-4", "VOLEIBOL-03", "95,00", "11/02/2027", "", "0,00", "0,00", "0,00", "10/03/2027", "0,00"],
  ]],
  ["99 - OCORRÊNCIA DESCONHECIDA", [
    ["JOANA / OTAVIA KERBER", "699-7", "VOLEIBOL-02", "95,00", "12/02/2027", "", "0,00", "0,00", "0,00", "10/02/2027", "0,00"],
  ]],
];

// Segundo relatório (período seguinte), para testar o que a conciliação já aprendeu e casos novos:
// sacados já confirmados, atraso de janeiro com juros, erro de digitação ("FERNADA"), irmãs com valores
// diferentes (uma com desconto), mês pago em dobro, dois meses num boleto e uma pessoa fora do cadastro.
// Antes de importar, gere as cobranças de março de 2027 no Painel.
const GRUPOS_2 = [
  ["58 - LIQUIDAÇÃO - VIA COMPENSAÇÃO", [
    ["NEIVA / BRUNO E CARLA", "801-3", "VOLEIBOL-03", "290,00", "05/03/2027", "08/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "290,00"],
    ["VERA - LIA KRAUSE", "802-1", "VOLEIBOL-03", "85,50", "06/03/2027", "09/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "85,50"],
    ["CRISTIANE / LAURA SCHNEIDER", "803-0", "VOLEIBOL-03", "135,00", "08/03/2027", "09/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "135,00"],
    ["ELISA / VALENTINA BOHNEN", "804-8", "VOLEIBOL-01", "135,00", "18/02/2027", "19/02/2027", "5,40", "0,00", "0,00", "10/01/2027", "140,40"],
    ["RAQUEL / NATALIA BECKER", "805-6", "VOLEIBOL-01", "135,00", "22/02/2027", "23/02/2027", "5,94", "0,00", "0,00", "10/01/2027", "140,94"],
    ["FERNADA / CLARA HAUSCHILD", "806-4", "VOLEIBOL-03", "95,00", "09/03/2027", "10/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "95,00"],
    ["MARIA / ANA SILVA", "807-2", "VOLEIBOL-02", "185,00", "19/02/2027", "22/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "185,00"],
    ["PAULO / ISADORA E HELENA WEBER", "808-0", "VOLEIBOL-03", "220,50", "04/03/2027", "05/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "220,50"],
    ["KELLY / MARIA EDUARDA SCHMITT", "809-9", "VOLEIBOL-03", "290,00", "10/03/2027", "11/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "290,00"],
    ["CLAUDIA / ESTELA MARQUARDT", "810-2", "VOLEIBOL-03", "150,00", "03/03/2027", "04/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "150,00"],
    ["JOANA / OTAVIA KERBER", "811-0", "VOLEIBOL-03", "95,00", "09/03/2027", "10/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "95,00"],
    ["DENISE / CAROLINA WAGNER", "812-9", "VOLEIBOL-03", "135,00", "07/03/2027", "08/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "135,00"],
    ["GUSTAVO / LARA E ENZO DIEHL", "813-7", "VOLEIBOL-03", "240,00", "10/03/2027", "11/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "240,00"],
  ]],
  ["68 - LIQUIDAÇÃO - DÉBITO EM CONTA", [
    ["VIVIANE / GABRIELA E MARINA ARNT", "814-5", "VOLEIBOL-03", "190,00", "10/03/2027", "10/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "190,00"],
  ]],
  ["215 - LIQUIDAÇÃO COBRANÇA - INTERCREDIS", [
    ["MARTA / ANA JULIA KUNZ", "815-3", "VOLEIBOL-03", "135,00", "09/03/2027", "11/03/2027", "0,00", "0,00", "0,00", "10/03/2027", "135,00"],
  ]],
  ["11 - BAIXA POR DECURSO DE PRAZO", [
    ["SANDRA / ALICE GRAVE", "780-1", "VOLEIBOL-02", "185,00", "12/03/2027", "", "0,00", "0,00", "0,00", "10/02/2027", "0,00"],
    ["ROSANE / SOFIA MALLMAN", "781-0", "VOLEIBOL-02", "135,00", "12/03/2027", "", "0,00", "0,00", "0,00", "10/02/2027", "0,00"],
  ]],
  ["82 - BAIXA - PEDIDO CEDENTE", [
    ["TIAGO / MATEUS MORAES", "782-8", "VOLEIBOL-04", "95,00", "11/03/2027", "", "0,00", "0,00", "0,00", "10/04/2027", "0,00"],
  ]],
];

async function gerar(SUFIXO, GRUPOS, INI, FIM) {
  const soma = (linhas) => linhas.reduce((t, l) => t + Number(l[3].replace(".", "").replace(",", ".")), 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
  // Planilha e CSV: mesmo arranjo do PDF (cabeçalho com rótulos; para cada grupo: título, títulos das colunas,
  // boletos na ordem de colunas do PDF e linha de total). O layout exato da planilha do Sicoobnet ainda não foi visto.
  const ordemPdf = (b, pago) => [b[0], b[1], b[2], b[5], b[9], "", b[3], b[6], b[7], b[8], b[4], pago ? b[10] : b[3]];
  const titulosPlanilha = (pago) => ["Sacado", "Nosso Número", "Seu Número", "Dt. Previsão Crédito", "Vencimento", "Dt. Limite Pgto", "Valor (R$)",
    "Vlr. Mora", "Vlr. Desc.", "Vlr. Outros Acresc.", pago ? "Dt. Liquid." : "Dt. Baixa", pago ? "Vlr. Cobrado" : "Vlr. Baixado"];
  const linhas = [
    ["Relatório - Títulos por Período"],
    ["Cedente:", "0000000 - CLUBE FICTÍCIO DE VÔLEI"],
    ["Tipo Consulta:", "Liquidação e baixa", "Data Inicial:", INI, "Data Final:", FIM],
    ["Conta Corrente:", "0000000", "Cod. Contrato:", "0000000"],
  ];
  for (const [titulo, boletos] of GRUPOS) {
    const pago = /LIQUIDA/.test(titulo);
    const [cod, ...resto] = titulo.split(" - ");
    linhas.push([`${cod}-${resto.join(" - ")}`], titulosPlanilha(pago), ...boletos.map((b) => ordemPdf(b, pago)));
    linhas.push([`Total do grupo: ${soma(boletos)}`, `Qtd. de títulos: ${boletos.length}`]);
  }
  const largura = Math.max(...linhas.map((l) => l.length));
  await writeExcelFile(linhas.map((l) => Array.from({ length: largura }, (_, i) => (l[i] ? { value: l[i] } : null)))).toFile(`${PASTA}/sicoob-relatorio-ficticio${SUFIXO}.xlsx`);
  writeFileSync(`${PASTA}/sicoob-relatorio-ficticio${SUFIXO}.csv`, linhas.map((l) => l.map((c) => `"${c}"`).join(";")).join("\n"));

  // PDF no layout do relatório real do Sicoobnet (Relatório - Títulos por Período):
  // cabeçalho com rótulos, título do grupo ("11-BAIXA POR DECURSO DE PRAZO") antes de cada tabela,
  // títulos das colunas repetidos em cada grupo (alguns em duas linhas), células com borda,
  // sacado longo quebrando em duas linhas e os números centralizados na altura da linha.
  const VERDE = "#1f9aa5";
  const COLS = [
    ["Sacado", 126, "left"], ["Nosso Número", 72, "right"], ["Seu Número", 70, "right"], ["Dt. Previsão Crédito", 72, "center"],
    ["Vencimento", 70, "center"], ["Dt. Limite\nPgto", 48, "center"], ["Valor (R$)", 48, "right"], ["Vlr. Mora", 40, "right"],
    ["Vlr. Desc.", 40, "right"], ["Vlr. Outros\nAcresc.", 46, "right"], ["DATA", 60, "center"], ["VALOR", 56, "right"],
  ];
  const borda = { borderRightWidth: 0.6, borderColor: "#000" };
  const cel = (txt, [, w, alinha], extra = {}) => h(View, { style: { width: w, ...borda, paddingHorizontal: 2, justifyContent: "center", ...extra } },
    h(Text, { style: { fontSize: 6.8, textAlign: alinha } }, txt));
  const rot = (t) => h(Text, { style: { fontSize: 7.5, fontFamily: "Helvetica-Bold" } }, t);
  const val = (t) => h(Text, { style: { fontSize: 7.5 } }, t);
  const linhaCab = (...pares) => h(View, { style: { flexDirection: "row", marginBottom: 3 } },
    ...pares.map(([r, v, w]) => h(View, { style: { flexDirection: "row", width: w } }, h(View, { style: { width: 75 } }, rot(r)), val(v))));
  const grupos = GRUPOS.map(([titulo, boletos]) => {
    const pago = /LIQUIDA/.test(titulo);
    const cols = COLS.map((c, i) => (i === 10 ? [pago ? "Dt. Liquid." : "Dt. Baixa", c[1], c[2]] : i === 11 ? [pago ? "Vlr. Cobrado" : "Vlr. Baixado", c[1], c[2]] : c));
    const [cod, ...resto] = titulo.split(" - ");
    return h(View, { key: titulo, style: { marginTop: 4 } },
      h(Text, { style: { fontSize: 7.5, fontFamily: "Helvetica-Bold", marginBottom: 2 } }, `${cod}-${resto.join(" - ")}`),
      h(View, { style: { borderWidth: 0.6, borderColor: "#000" } },
        h(View, { style: { flexDirection: "row", backgroundColor: VERDE, minHeight: 20 } },
          ...cols.map((c) => h(View, { style: { width: c[1], ...borda, borderColor: "#fff", justifyContent: "center" } },
            h(Text, { style: { fontSize: 5.8, color: "#fff", fontFamily: "Helvetica-Bold", textAlign: "center" } }, c[0])))),
        ...boletos.map((b) => h(View, { wrap: false, style: { flexDirection: "row", minHeight: 22, borderTopWidth: 0.6, borderColor: "#000" } },
          // ordem das colunas no PDF real: Sacado, Nosso, Seu, Dt. Previsão, Vencimento, Dt. Limite, Valor, Mora, Desc., Outros, Dt. Liquid./Baixa, Vlr. Cobrado/Baixado
          ...ordemPdf(b, pago).map((t, i) => cel(t, cols[i]))))),
      h(Text, { style: { fontSize: 7, fontFamily: "Helvetica-Bold", marginTop: 2, textAlign: "right" } },
        `Total do grupo: ${soma(boletos)}     Qtd. de títulos: ${boletos.length}`));
  });
  const doc = h(Document, null, h(Page, { size: "A4", orientation: "landscape", style: { padding: 24, fontFamily: "Helvetica" } },
    h(View, { style: { flexDirection: "row", alignItems: "center", marginBottom: 8 } },
      h(Text, { style: { fontSize: 20, fontFamily: "Helvetica-Bold", color: "#00585e", width: 260 } }, "BANCO (FICTÍCIO)"),
      h(Text, { style: { fontSize: 17, fontFamily: "Helvetica-BoldOblique" } }, "Relatório  -  Títulos por Período")),
    linhaCab(["Cedente:", "0000000 - CLUBE FICTÍCIO DE VÔLEI", 700]),
    linhaCab(["Tipo Consulta:", "Liquidação e baixa", 300], ["Data Inicial:", INI, 220], ["Data Final:", FIM, 200]),
    linhaCab(["Conta Corrente:", "0000000", 520], ["Cod. Contrato:", "0000000", 200]),
    ...grupos));
  writeFileSync(`${PASTA}/sicoob-relatorio-ficticio${SUFIXO}.pdf`, await renderToBuffer(doc));
  console.log(`Gerado: ${PASTA}/sicoob-relatorio-ficticio${SUFIXO} (.pdf, .xlsx, .csv)`);
}

await gerar("", GRUPOS_1, "01/02/2027", "15/02/2027");
await gerar("-2", GRUPOS_2, "16/02/2027", "12/03/2027");
