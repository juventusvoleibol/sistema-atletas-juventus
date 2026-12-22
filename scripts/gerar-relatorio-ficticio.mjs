// Gera o relatório FICTÍCIO do Sicoob ("Títulos por Período – Liquidação e baixa") em planilha, CSV e PDF,
// no layout descrito no CLAUDE.md (9.2 e 9.3), com sacados que casam com as atletas fictícias do seed.
// Rodar na pasta do projeto: node scripts/gerar-relatorio-ficticio.mjs
import writeExcelFile from "write-excel-file/node";
import { writeFileSync } from "node:fs";
import React from "react";
import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";

const h = React.createElement;
const PASTA = "testes/ficticios";

// [sacado, nosso número, seu número, valor, dt liquid/baixa, dt crédito, mora, desc, acresc, vencimento, cobrado]
const GRUPOS = [
  ["58 - LIQUIDAÇÃO - VIA COMPENSAÇÃO", [
    ["CRISTIANE / LAURA SCHNEIDER", "701-1", "VOLEIBOL-02", "135,00", "08/02/2027", "09/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
    ["MARIA / ANA SILVA", "702-0", "VOLEIBOL-02", "185,00", "05/02/2027", "08/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "185,00"],
    ["NEIVA / BRUNO E CARLA", "703-8", "VOLEIBOL-02", "290,00", "09/02/2027", "10/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "290,00"],
    ["PAULO / ISADORA WEBER", "704-6", "VOLEIBOL-01", "135,00", "03/02/2027", "04/02/2027", "2,70", "0,00", "0,00", "10/01/2027", "137,70"],
    ["CLAUDIO /BIANCA M. FONTANA", "705-4", "VOLEIBOL-02", "185,00", "10/02/2027", "11/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "185,00"],
    ["CAROLINA WAGNER", "706-2", "VOLEIBOL-02", "135,00", "06/02/2027", "09/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
    ["VERA - LIA KRAUSE", "707-0", "VOLEIBOL-02", "85,50", "07/02/2027", "08/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "85,50"],
    ["ROSANE / SOFIA MALLMAN", "708-9", "VOLEIBOL-02", "135,00", "04/02/2027", "05/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
  ]],
  ["68 - LIQUIDAÇÃO - DÉBITO EM CONTA", [
    ["GUSTAVO / LARA E ENZO DIEHL", "709-7", "VOLEIBOL-02", "240,00", "10/02/2027", "10/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "240,00"],
  ]],
  ["215 - LIQUIDAÇÃO COBRANÇA - INTERCREDIS", [
    ["MARTA / ANA JULIA KUNZ", "710-0", "VOLEIBOL-02", "135,00", "09/02/2027", "11/02/2027", "0,00", "0,00", "0,00", "10/02/2027", "135,00"],
  ]],
  ["11 - BAIXA POR DECURSO DE PRAZO", [
    ["ELISA / VALENTINA BOHNEN", "690-3", "VOLEIBOL-01", "135,00", "12/02/2027", "", "0,00", "0,00", "0,00", "10/01/2027", "0,00"],
    ["RAQUEL / NATALIA BECKER", "691-1", "VOLEIBOL-01", "135,00", "12/02/2027", "", "0,00", "0,00", "0,00", "10/01/2027", "0,00"],
  ]],
  ["82 - BAIXA - PEDIDO CEDENTE", [
    ["TIAGO / MATEUS MORAES", "695-4", "VOLEIBOL-03", "95,00", "11/02/2027", "", "0,00", "0,00", "0,00", "10/03/2027", "0,00"],
  ]],
  ["99 - OCORRÊNCIA DESCONHECIDA", [
    ["JOANA / OTAVIA KERBER", "699-7", "VOLEIBOL-02", "95,00", "12/02/2027", "", "0,00", "0,00", "0,00", "10/02/2027", "0,00"],
  ]],
];
const TITULOS = ["Sacado", "Nosso Número", "Seu Número", "Valor (R$)", "Dt. Liquid./Dt. Baixa", "Dt. Previsão Crédito",
  "Vlr. Mora", "Vlr. Desc.", "Vlr. Outros Acresc.", "Vencimento", "Vlr. Cobrado/Vlr. Baixado"];
const soma = (linhas) => linhas.reduce((t, l) => t + Number(l[3].replace(".", "").replace(",", ".")), 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
const CABECALHO = [
  ["Relatório - Títulos por Período"],
  ["Tipo de consulta: Liquidação e baixa"],
  ["Período: 01/02/2027 a 15/02/2027"],
  ["Conta corrente: 00000-0 (FICTÍCIA)"],
  ["Cedente: CLUBE FICTÍCIO DE VÔLEI"],
  [],
];

// Planilha e CSV: título do grupo numa linha, boletos, linha de total
const linhas = [...CABECALHO, TITULOS];
for (const [titulo, boletos] of GRUPOS) {
  linhas.push([titulo]);
  linhas.push(...boletos);
  linhas.push([`Total do grupo: ${soma(boletos)}`, `Registros: ${boletos.length}`]);
}
const largura = Math.max(...linhas.map((l) => l.length));
await writeExcelFile(linhas.map((l) => Array.from({ length: largura }, (_, i) => (l[i] ? { value: l[i] } : null)))).toFile(`${PASTA}/sicoob-relatorio-ficticio.xlsx`);
writeFileSync(`${PASTA}/sicoob-relatorio-ficticio.csv`, linhas.map((l) => l.map((c) => `"${c}"`).join(";")).join("\n"));

// PDF: colunas em posições fixas; a ordem em que os textos são desenhados muda de uma linha para outra,
// como no PDF real (às vezes o sacado vem antes do número, às vezes depois).
const X = [20, 190, 240, 300, 350, 410, 470, 510, 550, 600, 660];
const W = [165, 48, 58, 48, 58, 58, 38, 38, 48, 58, 60];
const celula = (texto, i, y, negrito) => h(Text, { key: `${i}-${y}`, style: { position: "absolute", left: X[i], top: y, width: W[i], fontSize: 6.5, fontFamily: negrito ? "Helvetica-Bold" : "Helvetica" } }, texto);
const elementos = [];
let y = 20;
for (const [l] of CABECALHO.filter((c) => c.length)) { elementos.push(h(Text, { key: `c${y}`, style: { position: "absolute", left: 20, top: y, fontSize: 9 } }, l)); y += 13; }
y += 6;
TITULOS.forEach((t, i) => elementos.push(celula(t, i, y, true)));
y += 18;
let n = 0;
for (const [titulo, boletos] of GRUPOS) {
  elementos.push(h(Text, { key: `g${y}`, style: { position: "absolute", left: 20, top: y, fontSize: 8, fontFamily: "Helvetica-Bold" } }, titulo)); y += 13;
  for (const b of boletos) {
    const ordem = n++ % 2 ? [1, 0, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].reverse();
    ordem.forEach((i) => b[i] && elementos.push(celula(b[i], i, y)));
    y += 11;
  }
  elementos.push(h(Text, { key: `t${y}`, style: { position: "absolute", left: 20, top: y, fontSize: 7, fontFamily: "Helvetica-Bold" } }, `Total: ${soma(boletos)}    Registros: ${boletos.length}`));
  y += 18;
}
const doc = h(Document, null, h(Page, { size: "A4", orientation: "landscape" }, h(View, null, ...elementos)));
writeFileSync(`${PASTA}/sicoob-relatorio-ficticio.pdf`, await renderToBuffer(doc));
console.log("Gerados em", PASTA);
