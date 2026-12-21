import { Marca } from "@/components/Marca";
import { FormRecuperar } from "./FormRecuperar";

export default function RecuperarSenha() {
  return (
    <div className="acesso">
      <div className="bloco">
        <Marca />
        <h1>Esqueci minha senha</h1>
        <FormRecuperar />
      </div>
    </div>
  );
}
