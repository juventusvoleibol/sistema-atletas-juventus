export function EmConstrucao({ titulo, etapa, descricao }: { titulo: string; etapa: string; descricao: string }) {
  return (
    <>
      <div className="topo">
        <div>
          <h1>{titulo}</h1>
          <p className="sub">{descricao}</p>
        </div>
      </div>
      <div className="bloco">
        <p style={{ margin: 0 }}>Esta tela será construída na <b>{etapa}</b>.</p>
      </div>
    </>
  );
}
