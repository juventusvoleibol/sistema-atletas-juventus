# Checklist para colocar o sistema em uso (produção)

Passo a passo para criar o ambiente de **produção**, onde entram os dados reais. O **juventus-dev**
continua existindo só para testes, com dados fictícios. Siga na ordem e marque cada item.

> Preços e nomes de menus do Supabase e da Vercel mudam com o tempo. Se algo estiver diferente
> na tela, confira na documentação deles ou pergunte antes de seguir.

---

## Parte A. Agora, no juventus-dev (antes de qualquer dado real)

- [ ] **Rodar o SQL da etapa 8** (`juventus-dev-etapa8-seguranca.sql`) no SQL Editor do juventus-dev.
- [ ] **Cadastro público desligado:** Supabase → *Authentication* → *Sign In / Providers* → *Email*:
      a opção que permite novos cadastros (*Allow new users to sign up*) deve estar **desligada**.
      Sem isso, qualquer pessoa com o endereço do site poderia criar uma conta (ela não veria nada,
      porque não teria perfil, mas a conta existiria).
- [ ] **Senha:** em *Authentication* → *Policies/Password*: mínimo de **8** caracteres, exigindo **letras e números**.

## Parte B. Criar o projeto de produção no Supabase

1. [ ] Na organização **exclusiva da Juventus**, mudar para o plano **Pro** (*Billing*). Motivo: backup
       diário automático (o plano Free não tem). Conferir o preço atual na página de planos.
2. [ ] Criar um **projeto novo** chamado `juventus-producao`:
       - região: **South America (São Paulo)**, para ficar perto e no Brasil;
       - **o site e o banco precisam ficar na mesma região** (é a principal causa de lentidão): ao criar
         o projeto em São Paulo, pedir ao Claude para trocar a região da Vercel em `vercel.json` de
         `cle1` (Ohio, onde está o juventus-dev) para `gru1` (São Paulo);
       - senha do banco: **forte**, gerada pelo próprio Supabase e guardada num gerenciador de senhas
         (não em papel nem em mensagem).
3. [ ] No computador do desenvolvimento, gerar os arquivos SQL de produção (pasta do projeto):
       ```
       node scripts/gerar-sql-producao.mjs
       ```
       Isso cria `producao-sql/1-estrutura.sql` e `producao-sql/2-dados-iniciais.sql` (fora do git).
       Se preferir, peça ao Claude, que envia os dois arquivos prontos.
4. [ ] No **SQL Editor do projeto de produção**, rodar `1-estrutura.sql` (uma vez) e depois
       `2-dados-iniciais.sql` (uma vez). O segundo cria núcleos, turmas, preços de 2027, temporada,
       categorias, campos do cadastro e limiares da conciliação. **Não cria nenhum usuário nem atleta.**
5. [ ] Conferir: o SQL abaixo deve mostrar 0 atletas e 0 usuários.
       ```sql
       select (select count(*) from public.atletas) atletas, (select count(*) from auth.users) usuarios,
              (select count(*) from public.nucleos) nucleos, (select count(*) from public.turmas) turmas;
       ```

## Parte C. Login no projeto de produção (Authentication)

- [ ] **Cadastro público desligado** (mesma opção da Parte A).
- [ ] **Senha:** mínimo 8, com letras e números.
- [ ] **URL Configuration:**
      - *Site URL*: o endereço de produção do site (ex.: `https://sistema.juventusvolei.com.br`
        ou o endereço `.vercel.app` de produção);
      - *Redirect URLs*: o mesmo endereço seguido de `/auth/callback`.
      - *Sign In / Providers → Email*: ligar **"Secure password change"** e, se o plano oferecer,
        a proteção contra senhas vazadas. Conferir também que o cadastro público e o login anônimo
        estão **desligados**.
      - *Rate Limits*: limites baixos para login e envio de e-mail (o bloqueio do sistema vale para a
        tela de login; estes limites protegem quem tentar falar direto com o Supabase).
- [ ] **E-mail de recuperação de senha em português:** *Authentication* → *Emails* → *Reset password*:
      assunto "Juventus Vôlei: criar nova senha" e o corpo de `supabase/templates/recuperar-senha.html`
      (o link aponta para `/auth/confirmar`, que funciona mesmo se a pessoa abrir o e-mail em outro aparelho).
      **Sem isso, o link do e-mail padrão volta para o endereço errado ou só funciona no mesmo navegador.**
- [ ] **Envio de e-mails (SMTP próprio):** o envio padrão do Supabase serve só para testes (limite
      muito baixo). Para a recuperação de senha funcionar de verdade, configurar um SMTP em
      *Authentication* → *Emails* → *SMTP Settings*: de preferência um e-mail do domínio do clube
      ou um serviço de envio (ex.: Brevo, Resend). Testar com "Esqueci minha senha".

## Parte D. Usuários reais

1. [ ] **Primeiro admin** (uma vez só, porque a aba Usuários precisa de alguém admin para abrir):
       Supabase → *Authentication* → *Users* → *Add user* → *Create new user*: e-mail, senha forte e
       **Auto Confirm User** marcado. Depois, no SQL Editor (troque o e-mail e o nome):
       ```sql
       insert into public.perfis (id, nome, usuario, papel)
       select id, 'Nome da pessoa', 'nome.sobrenome', 'admin' from auth.users where email = 'pessoa@exemplo.com';
       ```
2. [ ] **Demais usuários:** pelo sistema, em **Administração → Usuários → Criar usuário** (nome, usuário
       `nome.sobrenome` — se ficar em branco, o sistema sugere — e e-mail). O sistema mostra o **usuário** e
       uma **senha provisória**; passe para a pessoa (pessoalmente ou por mensagem). No primeiro
       acesso ela é obrigada a criar a própria senha.
3. [ ] Treinadores: ao criar o usuário, ligue à pessoa da **Comissão técnica** (ou ligue depois, na comissão).
4. [ ] Combinar com cada pessoa: não compartilhar a senha e sair do sistema em computadores de uso
       coletivo (de todo modo, o sistema sai sozinho depois de 8 horas sem uso).
5. [ ] Quando alguém sair do clube: **Administração → Usuários → Desativar acesso**. O histórico fica.

## Parte E. Vercel

- [ ] **Plano:** o plano gratuito (Hobby) da Vercel é para uso pessoal e não comercial. Avaliar
      com o clube se cabe no uso de uma associação ou se é melhor o plano Pro. Conferir os termos atuais.
- [ ] **Variáveis de ambiente** (*Settings* → *Environment Variables*):
      - **Production:** `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` **do projeto de produção**;
      - **Preview:** os mesmos nomes com os valores do **juventus-dev** (para testes).
      - **`SUPABASE_SECRET_KEY`** (chave secreta do projeto de produção em Production; a do juventus-dev em
        Preview). O nome **não** pode começar com `NEXT_PUBLIC_`. Ela só é usada no servidor, para criar
        e desativar logins e controlar as tentativas de senha.
- [ ] **Publicar de novo** (*Deployments* → *Redeploy*) depois de mudar as variáveis.
- [ ] (Opcional) **Domínio próprio** em *Settings* → *Domains* (ex.: `sistema.juventusvolei.com.br`).
      Se usar, atualizar a *Site URL* e as *Redirect URLs* da Parte C.

## Parte F. Primeiro uso e conferência

- [ ] Entrar com cada perfil (admin, financeiro, treinador) e conferir o menu de cada um.
- [ ] Admin: conferir núcleos, turmas e preços de 2027; cadastrar a comissão técnica.
- [ ] Importar os formulários de **um núcleo** primeiro, conferir as fichas, depois os demais.
- [ ] Financeiro: gerar as cobranças de janeiro de 2027, fazer a **baixa em lote** de quem já pagou
      e importar o primeiro relatório do Sicoob.
- [ ] Treinador: gerar uma lista em PDF e conferir que não aparece nada de mensalidade.
- [ ] Testar "Esqueci minha senha" com um usuário real.

## Parte G. LGPD e rotina

- [ ] Formulários do Google: aplicar as recomendações do CLAUDE.md (12.2), principalmente as
      perguntas de **consentimento LGPD** e **uso de imagem**, e **remover** as perguntas de saúde e
      de foto do documento (o sistema já não guarda).
- [ ] Apagar as planilhas de respostas e os relatórios do banco baixados nos computadores depois de
      importados (o sistema já guarda o necessário).
- [ ] Mensalmente, o admin olha **Administração → Listas geradas** (quem gerou listas com dados de menores).
- [ ] Pedido de exclusão de dados por uma família: ficha da atleta → *Excluir definitivamente* (fica
      registrado quem, quando e o motivo).
- [ ] Backups: o plano Pro faz backup diário automático (guarda os últimos 7 dias). Conferir de vez em
      quando em *Database* → *Backups*. Restaurar volta o sistema **inteiro** para aquele dia (o que foi
      feito depois se perde) e deixa o site fora do ar por alguns minutos.
- [ ] **Cópia mensal guardada fora do Supabase** (garantia caso se perca o acesso à conta). Definir a
      pessoa responsável e um lembrete fixo (ex.: todo dia 1º). Passo a passo:
  1. No projeto de produção: *Database* → *Backups* → na cópia mais recente, **Download**.
  2. Proteger com senha antes de guardar (o arquivo tem dados de menores). Com o **7-Zip** (gratuito):
     botão direito no arquivo → *7-Zip* → *Adicionar ao arquivo…* → em "Criptografia", senha forte,
     **AES-256** e marcar **"Criptografar nomes de arquivos"** → OK.
  3. Guardar o arquivo protegido num pendrive ou HD externo **do clube**, em local fechado, ou numa pasta
     de nuvem só da diretoria. Nome sugerido: `backup-juventus-AAAA-MM.7z`.
  4. **Apagar o arquivo original sem senha** da pasta Downloads e da lixeira.
  5. A senha do 7-Zip fica num lugar seguro, conhecida por mais de uma pessoa da diretoria (sem ela a
     cópia não serve).
  6. Manter as cópias dos **últimos 12 meses**; ao guardar uma nova, apagar a de 13 meses atrás.
  - Essa cópia é só para desastre: restaurar exige alguém com conhecimento técnico, que carrega o
    arquivo num projeto novo do Supabase. Nos problemas comuns, usa-se o backup diário do painel.

## Parte H. Login (etapa 9, já pronta)

- Bloqueio de 15 minutos depois de 10 senhas erradas seguidas; saída automática depois de 8 horas sem uso.
- Se alguém ficar bloqueado e precisar entrar antes: **Administração → Usuários → Gerar nova senha provisória** (também tira o bloqueio).
