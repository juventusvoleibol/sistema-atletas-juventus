/**
 * Limpeza dos dados digitados (cadastro manual e importação dos formulários).
 * Regras da seção 7.4 do CLAUDE.md.
 */

/** Só os dígitos de um texto. */
export function digitos(texto: string | null | undefined): string {
  return String(texto ?? "").replace(/\D/g, "");
}

/** CPF válido: 11 dígitos, não todos iguais, dígitos verificadores corretos. */
export function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(cpf[i]) * (n + 1 - i);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

export type Resultado<T> = { valor: T; erro?: undefined } | { valor?: undefined; erro: string };

/** CPF digitado → só dígitos. Vazio → null. */
export function lerCpf(texto: string | null | undefined): Resultado<string | null> {
  const d = digitos(texto);
  if (!d) return { valor: null };
  if (d.length !== 11) return { erro: `CPF com ${d.length} dígitos (deveriam ser 11).` };
  if (!cpfValido(d)) return { erro: "CPF com dígito verificador inválido. Confira os números." };
  return { valor: d };
}

/** 12345678909 → 123.456.789-09 */
export function formatarCpf(cpf: string | null | undefined): string {
  const d = digitos(cpf);
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : String(cpf ?? "");
}

/**
 * Celular → "(DD) 9XXXX-XXXX" quando possível. Aceita com ou sem DDD e com o 55 do país.
 * Sem DDD, assume 51 (Teutônia). Se não der para entender, devolve só os dígitos.
 */
export function normalizarCelular(texto: string | null | undefined): string | null {
  let d = digitos(texto);
  if (!d) return null;
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 12 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 9) d = "51" + d;
  if (d.length === 8) d = "519" + d; // número antigo sem o 9
  if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + "9" + d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; // fixo
  return d;
}

/**
 * Data → "aaaa-mm-dd". Aceita dd/mm/aaaa, dd-mm-aaaa, dd/mm/aa, aaaa-mm-dd e o número de série do Excel.
 */
export function lerData(texto: string | number | null | undefined): Resultado<string | null> {
  if (texto === null || texto === undefined || String(texto).trim() === "") return { valor: null };
  const s = String(texto).trim();
  let dia: number, mes: number, ano: number;

  let m: RegExpMatchArray | null;
  if (typeof texto === "number" || /^\d{5}(\.\d+)?$/.test(s)) {
    // data do Excel: dias desde 30/12/1899
    const serie = Math.floor(Number(s));
    const d = new Date(Date.UTC(1899, 11, 30) + serie * 86400000);
    dia = d.getUTCDate(); mes = d.getUTCMonth() + 1; ano = d.getUTCFullYear();
  } else if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) {
    ano = +m[1]; mes = +m[2]; dia = +m[3];
  } else if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) {
    dia = +m[1]; mes = +m[2]; ano = +m[3];
    if (m[3].length === 2) ano += ano > 50 ? 1900 : 2000;
  } else {
    return { erro: `Data "${s}" não reconhecida. Use dd/mm/aaaa.` };
  }
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia || ano < 1900 || ano > 2100) {
    return { erro: `Data "${s}" não existe. Confira dia, mês e ano.` };
  }
  return { valor: `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}` };
}

/** "aaaa-mm-dd" → "dd/mm/aaaa" */
export function formatarData(iso: string | null | undefined): string {
  const m = String(iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** Altura → metros. Aceita "1,52", "1.52", "152" (cm), "1,52m", "152 cm". */
export function lerAltura(texto: string | number | null | undefined): Resultado<number | null> {
  const s = String(texto ?? "").trim().toLowerCase().replace(/\s/g, "").replace(/(cm|m)$/, "").replace(",", ".");
  if (!s) return { valor: null };
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return { erro: `Altura "${texto}" não reconhecida. Use metros, por exemplo 1,52.` };
  const metros = n >= 50 ? n / 100 : n;
  if (metros < 0.5 || metros > 2.5) return { erro: `Altura "${texto}" fora do esperado (entre 0,50 m e 2,50 m).` };
  return { valor: Math.round(metros * 100) / 100 };
}

/** Remove espaços extras de nomes e textos. */
export function limparTexto(texto: string | null | undefined): string {
  return String(texto ?? "").replace(/\s+/g, " ").trim();
}

/** Mesma regra da função normalizar() do banco: sem acento, maiúsculas, espaços únicos. */
export function normalizar(texto: string | null | undefined): string {
  return limparTexto(texto).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

/** Idade que a pessoa completa no ano informado. */
export function idadeNoAno(nascimentoIso: string, ano: number): number {
  return ano - Number(nascimentoIso.slice(0, 4));
}
