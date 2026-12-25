# ControleFinanceiro

## Frontend

Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` em `supabase/.env`.
Use `npm.cmd install`, `npm.cmd run dev` e `npm.cmd run build` para desenvolvimento e validação no Windows.
Mantenha `src/types/database.ts` sincronizado com o schema Supabase aplicado.

Em Authentication > URL Configuration no Supabase, permita a URL `/redefinir-senha` do domínio publicado (incluindo o domínio Cloudflare de produção) em Redirect URLs.

## Carteiras e aparência

O app oferece três carteiras independentes: Dinheiro em Conta (`main`), Vale-Alimentação (`va`) e Vale-Refeição (`vr`). A migração `20261225193000_split_benefit_wallets.sql` preserva os lançamentos e o saldo iniciais antigos de `benefit` em VA; como o schema anterior não diferenciava VA de VR, o histórico não é dividido automaticamente. Despesas fixas recorrentes anteriormente atribuídas a benefícios são migradas para `main`, pois despesas fixas da casa não podem consumir VA ou VR. A view mantém os campos legados de saldo temporariamente para compatibilidade.

O tema escuro neon é o padrão para novas instalações. A preferência é sincronizada com os metadados da conta Supabase e também mantida localmente para carregamento imediato. O app oferece resumo, extrato mensal, visão separada de VA/VR, metas com aportes apenas em `main`, limites por carteira/categoria e backup JSON do household.

Para aplicar migrations pendentes no projeto vinculado e regenerar as tipagens:

```powershell
$projectRef = "SEU_PROJECT_REF"
npx.cmd supabase link --project-ref $projectRef
npx.cmd supabase db push --linked
npx.cmd supabase gen types typescript --linked --schema public | Set-Content -Encoding utf8 src/types/database.ts
```
