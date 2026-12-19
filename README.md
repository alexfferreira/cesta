# Cesta — lista de compras compartilhada

Lista de compras sem login: cada lista tem um código de 6 caracteres. Quem tem o código entra na mesma lista e vê as mudanças ao vivo.

- SvelteKit 3 + Svelte 5, publicado na Vercel (`@sveltejs/adapter-vercel`)
- Supabase (Postgres) para guardar as listas; Realtime (Broadcast) para avisar os outros aparelhos
- Tema claro e escuro (segue o sistema, com botão na tela inicial)
- Funciona offline: as alterações ficam salvas no aparelho e são enviadas quando a conexão volta

## 1. Supabase

1. Crie um projeto em https://supabase.com (o plano grátis basta).
2. Abra **SQL Editor**, cole o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e rode.
3. Em **Project Settings › API** (ou **Data API**), copie a **Project URL** e a chave pública (**anon** ou **publishable**).
4. Em **Realtime › Settings**, deixe **"Allow public access"** ligado, para os aparelhos se avisarem das mudanças. Sem isso o app ainda funciona e se atualiza a cada 20 s ou quando você volta para a aba.

As tabelas ficam fechadas para acesso direto. O app só usa funções que exigem o código da lista, então ninguém consegue listar ou varrer as listas dos outros.

## 2. Vercel

1. Em https://vercel.com/new, importe este repositório (framework: SvelteKit, detectado sozinho).
2. Em **Environment Variables**, cadastre:
   - `VITE_SUPABASE_URL` = a Project URL
   - `VITE_SUPABASE_ANON_KEY` = a chave pública
3. Clique em **Deploy**. Cada push na branch `main` publica de novo sozinho.

## Rodar localmente

```bash
cp .env.example .env   # preencha com os dados do Supabase
npm install
npm run dev
```

## Estrutura

- `src/routes/+page.svelte`: tela inicial (entrar por código, listas recentes, criar lista)
- `src/routes/nova/+page.svelte`: criar lista → definir quantidades → código gerado
- `src/routes/l/[code]/+page.svelte`: tela de compra (valores, steppers, carrinho, offline, celebração)
- `src/lib/api.svelte.ts`: chamadas ao Supabase, fila offline e canal de tempo real
- `src/lib/parse.ts`: reconhece listas coladas (WhatsApp, marcadores, "2 café", "leite x6")
- `supabase/schema.sql`: tabelas e funções do banco

Um link `https://seu-app.vercel.app/?codigo=K7MQ2P` abre a tela inicial já entrando na lista.
