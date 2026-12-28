/**
 * Diagramação das listas (PDF e Word): escolhe a orientação da página, o tamanho da letra e a
 * largura de cada coluna conforme a quantidade de campos e o conteúdo, para nada ficar sobreposto.
 * Regra: nenhuma palavra (CPF, telefone, e-mail) é cortada; com muitas colunas, a letra diminui e a
 * página fica deitada. Larguras em pontos (1/72 de polegada), as mesmas medidas do PDF.
 */

export type PlanoLista = {
  paisagem: boolean;
  /** tamanho da letra das linhas, em pontos */
  fonte: number;
  /** espaço interno de cada célula, à esquerda e à direita */
  folga: number;
  /** largura da coluna de numeração (#) */
  larguraNumero: number;
  /** largura de cada coluna escolhida, na mesma ordem */
  larguras: number[];
  /** largura da coluna de assinatura (0 se não houver) */
  larguraAssinatura: number;
  /** linha mais alta quando há assinatura (espaço para assinar) */
  alturaMinimaLinha: number;
  /** só quando nem com a menor letra cabe: palavras muito longas podem ser quebradas */
  quebrarPalavras: boolean;
};

const A4 = { menor: 595.28, maior: 841.89 };
const MARGENS = 64; // 32 de cada lado
const FONTES = [9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5];
const LARGURA_BARLOW = 0.54; // largura média de uma letra da Barlow, em proporção ao tamanho
const LARGURA_TITULO_BARLOW = 0.62; // títulos em negrito (um pouco mais largos)

const palavras = (texto: string) => texto.split(/\s+/).filter(Boolean);
const maiorPalavra = (texto: string) => palavras(texto).reduce((m, p) => Math.max(m, p.length), 0);

/** Fontes: "barlow" (PDF) ou "arial" (Word, mais larga). */
export function planejarLista(
  rotulos: string[], linhas: string[][], assinatura = false, totalLinhas = linhas.length,
  fonteLetra: "barlow" | "arial" = "barlow",
  /** página já escolhida (ex.: bloco da comissão técnica na mesma página da lista) */
  paginaFixa?: "em_pe" | "deitada",
): PlanoLista {
  const fator = fonteLetra === "arial" ? 1.2 : 1;
  const LARGURA_LETRA = LARGURA_BARLOW * fator;
  const LARGURA_LETRA_TITULO = LARGURA_TITULO_BARLOW * fator;
  // medidas de cada coluna, em quantidade de letras
  const medidas = rotulos.map((rotulo, i) => {
    let palavra = 0;
    let texto = 0;
    for (const l of linhas) {
      const v = l[i] ?? "";
      palavra = Math.max(palavra, maiorPalavra(v));
      texto = Math.max(texto, v.length);
    }
    return {
      // a maior palavra precisa caber inteira; o título pode quebrar entre palavras
      minimo: Math.max(palavra, 3),
      minimoTitulo: Math.max(maiorPalavra(rotulo), 3),
      // o ideal é o texto inteiro numa linha só, até um limite (endereços longos quebram)
      ideal: Math.max(Math.min(texto, 42), Math.min(rotulo.length, 16)),
    };
  });
  const digitos = String(Math.max(totalLinhas, 1)).length;

  // guarda a primeira diagramação que coube; se nela os textos ficarem muito espremidos
  // (endereço em muitas linhas), tenta letra um pouco menor para dar mais espaço às colunas
  let primeiro: PlanoLista | null = null;
  const orientacoes = paginaFixa ? [paginaFixa === "deitada"] : [false, true];
  for (const paisagem of orientacoes) {
    const util = (paisagem ? A4.maior : A4.menor) - MARGENS;
    for (const fonte of FONTES) {
      // em pé, só com letra de bom tamanho; abaixo disso é melhor deitar a página
      if (!paisagem && fonte < 8 && !paginaFixa) break;
      const folga = fonte >= 8 ? 4 : fonte >= 6 ? 2.5 : 1.8;
      const letra = fonte * LARGURA_LETRA;
      const letraTitulo = fonte * LARGURA_LETRA_TITULO;
      const larguraNumero = digitos * letra + 2 * folga + 2;
      const larguraAssinatura = assinatura ? Math.max(paisagem ? 120 : 100, fonte * 13) : 0;
      const minimos = medidas.map((m) => Math.max(m.minimo * letra, m.minimoTitulo * letraTitulo) + 2 * folga + 1);
      const ideais = medidas.map((m, i) => Math.max(m.ideal * letra + 2 * folga + 1, minimos[i]));
      const fixo = larguraNumero + larguraAssinatura;
      const somaMinimos = minimos.reduce((a, b) => a + b, 0);
      if (fixo + somaMinimos > util) continue;

      // distribui a sobra: primeiro até o ideal de cada coluna, depois proporcional
      let sobra = util - fixo - somaMinimos;
      const larguras = [...minimos];
      const falta = ideais.map((v, i) => v - minimos[i]);
      const somaFalta = falta.reduce((a, b) => a + b, 0);
      const parte = somaFalta > 0 ? Math.min(1, sobra / somaFalta) : 1;
      if (somaFalta > 0) {
        larguras.forEach((_, i) => { larguras[i] += falta[i] * parte; });
        sobra -= somaFalta * parte;
      }
      if (sobra > 0) {
        const soma = larguras.reduce((a, b) => a + b, 0);
        larguras.forEach((v, i) => { larguras[i] += sobra * (v / soma); });
      }
      const plano: PlanoLista = {
        paisagem, fonte, folga, larguraNumero, larguras, larguraAssinatura,
        alturaMinimaLinha: assinatura ? Math.max(26, fonte * 3.2) : 0,
        quebrarPalavras: false,
      };
      primeiro ??= plano;
      // bom o suficiente: as colunas ganham pelo menos 35% do espaço que gostariam
      if (parte >= 0.35 || (paisagem && fonte <= 6)) return plano;
    }
  }
  if (primeiro) return primeiro;

  // Último recurso (muitíssimas colunas): menor letra, página deitada, larguras proporcionais
  // e palavras longas podem ser quebradas para nada ficar sobreposto.
  const fonte = FONTES[FONTES.length - 1];
  const deitada = paginaFixa ? paginaFixa === "deitada" : true;
  const util = (deitada ? A4.maior : A4.menor) - MARGENS;
  const larguraNumero = digitos * fonte * LARGURA_LETRA + 5;
  const larguraAssinatura = assinatura ? 90 : 0;
  // o título de cada coluna continua cabendo (só os dados longos podem ser quebrados)
  const pesos = medidas.map((m) => Math.max(Math.min(m.minimo, 14), m.minimoTitulo * (LARGURA_LETRA_TITULO / LARGURA_LETRA), 4));
  const somaPesos = pesos.reduce((a, b) => a + b, 0);
  const disponivel = util - larguraNumero - larguraAssinatura;
  return {
    paisagem: deitada, fonte, folga: 1.8, larguraNumero,
    larguras: pesos.map((p) => (p / somaPesos) * disponivel),
    larguraAssinatura, alturaMinimaLinha: assinatura ? 24 : 0, quebrarPalavras: true,
  };
}
