import { Marca } from "@/components/Marca";
import { FormRedefinir } from "./FormRedefinir";

export default function RedefinirSenha() {
  return (
    <div className="acesso">
      <div className="bloco">
        <Marca />
        <h1>Criar nova senha</h1>
        <FormRedefinir />
      </div>
    </div>
  );
}
