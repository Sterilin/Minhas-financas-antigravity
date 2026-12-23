# Como Configurar o Login Google (Passo a Passo para Leigos)

Para que **somente a sua conta Google** consiga abrir o site e ler/enviar PDFs no seu Google Drive, o Google exige um identificador público gratuito chamado **Client ID** (não é senha — é só o "RG" do seu site).

Leva cerca de **3 minutos** e você só faz **uma vez na vida**.

## Passo 1: Criar um projeto gratuito no Google Cloud
1. Acesse https://console.cloud.google.com/ com a sua conta `pedro.gioia01@gmail.com`.
2. No topo da tela, clique em **Selecionar projeto** → **Novo projeto**.
3. Dê o nome `Minhas Financas Pro` e clique em **Criar**.

## Passo 2: Ativar a API do Google Drive
1. No menu lateral esquerdo, vá em **APIs e serviços** → **Biblioteca**.
2. Pesquise por **Google Drive API**.
3. Clique nela e depois em **Ativar**.

## Passo 3: Configurar a Tela de Permissão (Trava de Segurança #1)
1. No menu lateral, vá em **APIs e serviços** → **Tela de permissão OAuth** (ou **Google Auth Platform → Público-alvo**).
2. Escolha **Externo** e clique em **Criar**.
3. Preencha:
   - **Nome do app:** `Minhas Finanças Pro`
   - **E-mail de suporte:** `pedro.gioia01@gmail.com`
   - **E-mail do desenvolvedor:** `pedro.gioia01@gmail.com`
4. Deixe o status em **Testando (Testing)** — **não publique para todo mundo!**
5. Na seção **Usuários de teste (Test users)**, adicione **apenas** `pedro.gioia01@gmail.com`.
   - *Por quê?* Assim o próprio Google bloqueia qualquer outra conta antes mesmo do site carregar.
6. Em **Escopos (Data Access)**, adicione `https://www.googleapis.com/auth/drive` (para ler e salvar PDFs nas suas 3 pastas).

## Passo 4: Gerar o Client ID do site
1. Vá em **APIs e serviços** → **Credenciais** → **Criar credenciais** → **ID do cliente OAuth**.
2. Em **Tipo de aplicativo**, escolha **Aplicativo da Web**.
3. Nome: `Minhas Financas Web`.
4. Em **Origens JavaScript autorizadas**, clique em **Adicionar URI** e inclua estas duas linhas:
   - `https://sterilin.github.io`
   - `http://localhost:5173`
5. Clique em **Criar** e **copie o Client ID** (ele termina com `.apps.googleusercontent.com`).

## Passo 5: Salvar o Client ID no GitHub (para publicação automática)
1. Abra o repositório `Sterilin/Minhas-financas-antigravity` no GitHub.
2. Vá em **Settings** → **Secrets and variables** → **Actions**.
3. Clique na aba **Variables** → **New repository variable**.
4. Crie estas duas variáveis:
   - Name: `VITE_GOOGLE_CLIENT_ID` | Value: *(cole o Client ID copiado)*
   - Name: `VITE_ALLOWED_EMAIL` | Value: `pedro.gioia01@gmail.com`
5. **Importante (passo que mais gera dúvida!):** criar ou alterar variáveis no GitHub **não** atualiza automaticamente o site que já estava no ar. Para o novo `VITE_GOOGLE_CLIENT_ID` entrar no site publicado:
   - Vá na aba **Actions** do repositório → clique em **Deploy GitHub Pages** no menu esquerdo → clique no botão **Run workflow** → **Run workflow** *(ou aprove um novo Pull Request)*.
   - Espere o ícone ficar verde e abra o site com **atualização forçada** (`Ctrl+Shift+R` no computador, ou feche e abra a aba no celular) para limpar o cache antigo.
   - No log do passo **Verificar variáveis OAuth (sem expor valores)** você pode confirmar que aparece `VITE_GOOGLE_CLIENT_ID: OK (definida)`.

## Para testar localmente no seu computador (opcional)
1. Copie `.env.example` para `.env.local`.
2. Cole o `VITE_GOOGLE_CLIENT_ID` dentro do `.env.local` e rode `npm run dev`.
3. O `.env.local` já está no `.gitignore`, então nunca vai para o GitHub.
