// Gera a planilha FICTÍCIA de respostas do formulário (Competitivo feminino) para testar a importação.
// Rodar na pasta do projeto: node scripts/gerar-planilha-ficticia.mjs
// Os CPFs seguem a mesma regra do seed (supabase/seed.sql), para casar com as atletas fictícias.
import writeExcelFile from "write-excel-file/node";
import { writeFileSync } from "node:fs";

function cpfFicticio(n) {
  const base = String((n * 7919 + 12345) % 999999999).padStart(9, "0");
  const dv = (s, peso) => { let soma = 0; for (let i = 0; i < s.length; i++) soma += Number(s[i]) * (peso - i); const r = soma % 11; return r < 2 ? 0 : 11 - r; };
  const d1 = dv(base, 10);
  const d2 = dv(base + d1, 11);
  return `${base}${d1}${d2}`;
}
const fmt = (c) => `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`;

const PERGUNTAS = [
  "Carimbo de data/hora", "Selecione a turma:", "Nome completo do aluno:", "Data de nascimento:", "Altura:", "CPF:",
  "Celular do aluno:", "Escola que estuda:", "Série:", "Turno em que estuda:", "Endereço:", "Tem problema de saúde? Se sim, qual?",
  "Já frequentou outra escolinha ou outro clube? Se sim, qual?", "Nome do pai:", "CPF do pai:", "Celular do pai:", "Email do pai:",
  "Nome da mãe:", "CPF da mãe:", "Celular da mãe:", "Email da mãe", "Responsável financeiro:", "Foto do documento de identidade do aluno:",
];

// [turma, nome, nascimento (dd/mm/aaaa), altura, cpf, celular, escola, série, turno, endereço, saúde, clube,
//  pai, cpf pai, cel pai, email pai, mãe, cpf mãe, cel mãe, email mãe, financeiro]
// família N do seed: mãe = cpf 1000+N, pai = cpf 2000+N; atleta seq S = cpf S
const linhas = [
  // já cadastradas (atualizam)
  ["Mirim A", "Laura Schneider", "02/02/2013", "1,58", fmt(cpfFicticio(1)), "51 99037-0271", "Colégio Teutônia", "8º ano", "Manhã", "Rua das Flores, 107, Centro, Teutônia", "Não", "Não",
    "Ricardo Schneider", fmt(cpfFicticio(2001)), "(51) 99037-2271", "ricardo.1@exemplo.com", "Cristiane Schneider", fmt(cpfFicticio(1001)), "(51) 99037-1271", "cristiane.1@exemplo.com", "a mãe"],
  ["Mirim A", "Sofia Mallmann", "04/04/2014", "1.49", fmt(cpfFicticio(3)), "", "Escola São José", "7º ano", "Tarde", "Rua das Flores, 121, Centro, Teutônia", "Rinite", "Não",
    "Jorge Mallmann", fmt(cpfFicticio(2003)), "51 99111 2223", "jorge.3@exemplo.com", "Rosane Mallmann", fmt(cpfFicticio(1003)), "51 99111 1113", "rosane.3@exemplo.com", "Rosane"],
  ["Infantil A (G2)", "Isadora Weber", "15/07/2011", "167", fmt(cpfFicticio(6)), "51992221626", "Escola Estadual Centro", "9º ano", "Manhã", "Rua das Flores, 142, Centro, Teutônia", "Não", "Não",
    "Paulo Weber", fmt(cpfFicticio(2006)), "(51) 99222-3626", "paulo.6@exemplo.com", "Simone Weber", fmt(cpfFicticio(1006)), "(51) 99222-2626", "simone.6@exemplo.com", "pai"],
  // novas (Marina e Rafaela são irmãs da Otávia Kerber, família 19 do seed: mesmos pais)
  ["Mirim A", "Marina Kerber", "14/05/2013", "1,52", fmt(cpfFicticio(901)), "51 99888-1122", "Escola Estadual Centro", "8º ano", "manhã", "Rua dos Ipês, 210, Languiru, Teutônia", "Não", "Escolinha municipal",
    "Leandro Kerber", fmt(cpfFicticio(2019)), "(51) 99777-3344", "LEANDRO.K@EXEMPLO.COM", "Joana Kerber", fmt(cpfFicticio(1019)), "51997776655", "joana.k@exemplo.com", "mãe"],
  ["Mirim B", "Rafaela Kerber", "20/10/2014", "1,45", fmt(cpfFicticio(902)), "", "Escola Estadual Centro", "6º ano", "Manhã", "Rua dos Ipês, 210, Languiru, Teutônia", "Não", "Não",
    "Leandro Kerber", fmt(cpfFicticio(2019)), "(51) 99777-3344", "leandro.k@exemplo.com", "Joana Kerber", fmt(cpfFicticio(1019)), "(51) 99777-6655", "joana.k@exemplo.com", "A mãe"],
  ["Infantil B (G1)", "Camila Becker", "11/01/2012", "1,63", fmt(cpfFicticio(903)), "51 98765-4321", "Colégio Municipal Norte", "9º ano", "Tarde", "Rua das Flores, 303, Centro, Teutônia", "Não", "Não",
    "Eduardo Becker", fmt(cpfFicticio(2029)), "", "", "Raquel Becker", fmt(cpfFicticio(1029)), "", "", "o pai"],
  ["Infanto", "Lívia Prass", "30/06/2009", "1,72", fmt(cpfFicticio(904)), "51 99654-1234", "Escola São José", "1º ano EM", "Noite", "Av. Principal, 55, Teutônia", "Não", "Clube X",
    "Fernando Prass", fmt(cpfFicticio(4904)), "51 99654-0000", "fernando.p@exemplo.com", "", fmt(cpfFicticio(5904)), "", "", "Fernando"],
  ["Mirim B", "Yasmin Dorneles", "3/9/2012", "152", fmt(cpfFicticio(905)), "99876-5432", "Escola Estadual Centro", "8º ano", "Tarde", "Rua B, 9, Teutônia", "Não", "Não",
    "Marcos Dorneles", fmt(cpfFicticio(4905)), "51 99000-1111", "", "Paula Dorneles", fmt(cpfFicticio(5905)), "51 99000-2222", "", "os dois"],
  ["Infantil A (G2)", "Bianca Dresch", "08/08/2011", "1,60", fmt(cpfFicticio(906)), "", "Escola São José", "9º ano", "tarde", "Rua C, 10, Teutônia", "Não", "Não",
    "Otávio Dresch", "", "51 99333-4444", "", "Clara Dresch", fmt(cpfFicticio(5906)), "51 99333-5555", "clara.d@exemplo.com", "mae"],
  // com problema
  ["Mirim A", "Bruna Arnt", "01/01/2013", "1,50", "529.982.247-2", "", "Escola X", "8º ano", "Manhã", "Rua D, 1", "Não", "Não",
    "Pai Arnt", fmt(cpfFicticio(4907)), "", "", "Mãe Arnt", fmt(cpfFicticio(5907)), "", "", "mãe"],
  ["Mirim C", "Lara Petry", "05/05/2013", "1,51", fmt(cpfFicticio(908)), "", "Escola X", "8º ano", "Manhã", "Rua E, 2", "Não", "Não",
    "Pai Petry", fmt(cpfFicticio(4908)), "", "", "Mãe Petry", fmt(cpfFicticio(5908)), "", "", "pai"],
  ["Mirim B", "Júlia Rauber", "06/06/2014", "1,40", "123.456.789-00", "", "Escola X", "7º ano", "Tarde", "Rua F, 3", "Não", "Não",
    "Pai Rauber", fmt(cpfFicticio(4909)), "", "", "Mãe Rauber", fmt(cpfFicticio(5909)), "", "", "mãe"],
];

const carimbo = (i) => `20/12/2026 ${String(10 + i).padStart(2, "0")}:15:00`;
const completas = linhas.map((l, i) => [carimbo(i), ...l.slice(0, 10), l[10], l[11], ...l.slice(12, 21), "https://drive.google.com/open?id=FICTICIO"]);
// a ordem acima segue as perguntas: turma..endereço (10), saúde, clube, pai(4), mãe(4), financeiro, foto
for (const l of completas) if (l.length !== PERGUNTAS.length) throw new Error("linha com número errado de colunas");

// CSV (como o Google Forms baixa)
const csv = [PERGUNTAS, ...completas].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
writeFileSync("testes/ficticios/formulario-competitivo-feminino.csv", "\uFEFF" + csv);

// XLSX, com a data de nascimento como data de verdade (como no Excel)
const paraData = (s) => { const [d, m, a] = s.split("/").map(Number); return new Date(Date.UTC(a, m - 1, d)); };
const dadosXlsx = [
  PERGUNTAS.map((p) => ({ value: p, fontWeight: "bold" })),
  ...completas.map((l) => l.map((c, j) => (j === 3 ? { value: paraData(c), type: Date, format: "dd/mm/yyyy" } : { value: c, type: String }))),
];
await writeExcelFile(dadosXlsx).toFile("testes/ficticios/formulario-competitivo-feminino.xlsx");
console.log(`Planilhas fictícias geradas: ${completas.length} respostas.`);
