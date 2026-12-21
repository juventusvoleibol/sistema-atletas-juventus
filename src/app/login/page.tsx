import { Suspense } from "react";
import { Marca } from "@/components/Marca";
import { FormLogin } from "./FormLogin";

export default function Login() {
  return (
    <div className="acesso">
      <div className="bloco">
        <Marca />
        <h1>Entrar</h1>
        <Suspense>
          <FormLogin />
        </Suspense>
      </div>
    </div>
  );
}
