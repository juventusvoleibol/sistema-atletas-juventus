"use client";

/** Caixa "marcar todas" para as caixas de um formulário (pelo nome do campo). */
export function MarcarTodas({ formulario, campo }: { formulario: string; campo: string }) {
  return (
    <input
      type="checkbox"
      aria-label="Marcar todas"
      onChange={(e) => {
        document.querySelectorAll<HTMLInputElement>(`#${formulario} input[name="${campo}"]`).forEach((c) => { c.checked = e.target.checked; });
      }}
    />
  );
}
