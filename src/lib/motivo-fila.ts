/** Resume o motivo da fila "A conferir" num selo curto (o texto completo aparece ao revisar). */
export function motivoCurto(motivo: string | null): string {
  const m = motivo ?? "";
  if (/Conciliação desfeita/i.test(m)) return "Conciliação desfeita";
  if (/não tem cobrança/i.test(m)) return "Mês sem cobrança";
  if (/pagamento em dobro|já está paga/i.test(m)) return "Mês já pago";
  if (/parecido com mais de uma/i.test(m)) return "Mais de uma atleta parecida";
  if (/nenhuma atleta parecida|Não foi possível identificar/i.test(m)) return "Atleta não encontrada";
  if (/diferente da mensalidade/i.test(m)) return "Valor diferente";
  if (/incompleto|diferente do cadastro/i.test(m)) return "Nome incompleto";
  return "Conferir";
}
