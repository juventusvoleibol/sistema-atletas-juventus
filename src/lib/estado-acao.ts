/** Resposta de uma ação de formulário: mensagem de erro ou de sucesso. */
export type EstadoAcao = { erro?: string; ok?: string; vez?: number; campos?: string[] };

export const ESTADO_INICIAL: EstadoAcao = {};

export function erro(mensagem: string): EstadoAcao {
  return { erro: mensagem, vez: Date.now() };
}

export function ok(mensagem: string): EstadoAcao {
  return { ok: mensagem, vez: Date.now() };
}
