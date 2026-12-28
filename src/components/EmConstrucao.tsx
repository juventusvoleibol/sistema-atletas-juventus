/** Tela ainda não construída: título, o que ela vai ter e o aviso de que vem depois. */
export function EmConstrucao({ titulo, descricao, aviso }: { titulo: string; descricao: string; aviso: React.ReactNode }) {
  return (
    <>
      <div className="topo">
        <div>
          <h1>{titulo}</h1>
          <p className="sub">{descricao}</p>
        </div>
      </div>
      <div className="bloco">
        <p style={{ margin: 0 }}>{aviso}</p>
      </div>
    </>
  );
}
