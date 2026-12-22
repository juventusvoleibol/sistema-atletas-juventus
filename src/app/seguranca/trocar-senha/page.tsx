import { redirect } from "next/navigation";
import { usuarioAtual } from "@/lib/usuario";
import { FormTrocarSenha } from "./FormTrocarSenha";

export default async function TrocarSenha() {
  const usuario = await usuarioAtual();
  if (!usuario.trocarSenha) redirect("/seguranca");
  return (
    <>
      <h1>Crie a sua senha</h1>
      <p className="fraco">Você entrou com uma senha provisória. Escolha uma senha só sua, com pelo menos 8 caracteres, letras e números.</p>
      <FormTrocarSenha />
    </>
  );
}
