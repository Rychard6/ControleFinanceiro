# ControleFinanceiro

## Frontend

Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` em `supabase/.env`.
Use `npm install`, `npm run dev` e `npm run build` para desenvolvimento e validação.
Mantenha `src/types/database.ts` sincronizado com o schema Supabase aplicado.

Em Authentication > URL Configuration no Supabase, permita a URL `/redefinir-senha` do domínio publicado (incluindo o domínio Cloudflare de produção) em Redirect URLs.

Para aplicar migrations pendentes no projeto vinculado e regenerar as tipagens:

```powershell
$projectRef = "SEU_PROJECT_REF"
npx.cmd supabase link --project-ref $projectRef
npx.cmd supabase db push --linked
npx.cmd supabase gen types typescript --linked --schema public | Set-Content -Encoding utf8 src/types/database.ts
```
