-- =====================================================
-- Fase 2: Contas, Categorias, Lançamentos, Transferências e Divisão do Casal
-- =====================================================

-- 1. CONTAS
create table public.accounts (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households(id) on delete cascade,

    name text not null,
    type text not null
        check (type in ('checking', 'cash', 'savings', 'benefit', 'investment')),
    initial_balance_cents bigint not null default 0,
    counts_towards_free_cash boolean not null default true,
    is_archived boolean not null default false,

    created_by uuid not null default auth.uid() references public.profiles(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    constraint accounts_name_not_empty
        check (length(trim(name)) > 0)
);

create index accounts_household_id_idx
on public.accounts(household_id);

create trigger accounts_updated_at
before update on public.accounts
for each row
execute function public.set_updated_at();

-- 2. CATEGORIAS
create table public.categories (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households(id) on delete cascade,

    name text not null,
    type text not null check (type in ('income', 'expense')),
    icon text not null default 'tag',
    color text not null default '#7c3aed',
    is_archived boolean not null default false,

    created_by uuid not null default auth.uid() references public.profiles(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    constraint categories_name_not_empty
        check (length(trim(name)) > 0)
);

create index categories_household_id_idx
on public.categories(household_id);

create unique index categories_unique_name_per_household_idx
on public.categories(household_id, type, lower(trim(name)));

create trigger categories_updated_at
before update on public.categories
for each row
execute function public.set_updated_at();

-- 3. TRANSAÇÕES (Entradas, Despesas e Transferências)
create table public.transactions (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households(id) on delete cascade,

    account_id uuid not null references public.accounts(id) on delete restrict,
    destination_account_id uuid references public.accounts(id) on delete restrict,
    category_id uuid references public.categories(id) on delete restrict,

    type text not null check (type in ('income', 'expense', 'transfer')),
    amount_cents bigint not null check (amount_cents > 0),
    description text not null default '',
    occurred_on date not null default current_date,

    paid_by uuid not null default auth.uid() references public.profiles(id),
    ownership_type text not null default 'shared'
        check (ownership_type in ('individual', 'shared', 'custom')),
    status text not null default 'paid'
        check (status in ('pending', 'paid')),

    idempotency_key uuid,

    created_by uuid not null default auth.uid() references public.profiles(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    constraint transactions_type_consistency check (
        (
            type = 'transfer'
            and destination_account_id is not null
            and destination_account_id <> account_id
            and category_id is null
        )
        or
        (
            type in ('income', 'expense')
            and destination_account_id is null
            and category_id is not null
        )
    )
);

create index transactions_household_date_idx
on public.transactions(household_id, occurred_on desc);

create index transactions_account_id_idx
on public.transactions(account_id);

create index transactions_destination_account_id_idx
on public.transactions(destination_account_id)
where destination_account_id is not null;

create index transactions_category_id_idx
on public.transactions(category_id)
where category_id is not null;

create unique index transactions_idempotency_key_idx
on public.transactions(household_id, idempotency_key)
where idempotency_key is not null;

create trigger transactions_updated_at
before update on public.transactions
for each row
execute function public.set_updated_at();

-- Valida que conta, conta destino, categoria e pagador pertencem ao mesmo ambiente
create or replace function public.validate_transaction_integrity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    v_cat_type text;
begin
    if not exists (
        select 1 from public.accounts a
        where a.id = new.account_id
          and a.household_id = new.household_id
    ) then
        raise exception 'Conta de origem não pertence a este ambiente';
    end if;

    if new.destination_account_id is not null and not exists (
        select 1 from public.accounts a
        where a.id = new.destination_account_id
          and a.household_id = new.household_id
    ) then
        raise exception 'Conta de destino não pertence a este ambiente';
    end if;

    if new.category_id is not null then
        select c.type into v_cat_type
        from public.categories c
        where c.id = new.category_id
          and c.household_id = new.household_id;

        if not found then
            raise exception 'Categoria não pertence a este ambiente';
        end if;

        if v_cat_type <> new.type then
            raise exception 'Tipo da categoria incompatível com o tipo do lançamento';
        end if;
    end if;

    if not exists (
        select 1 from public.household_members hm
        where hm.household_id = new.household_id
          and hm.user_id = new.paid_by
    ) then
        raise exception 'Pagador não pertence a este ambiente';
    end if;

    return new;
end;
$$;

create trigger transactions_validate_integrity
before insert or update on public.transactions
for each row
execute function public.validate_transaction_integrity();

-- 4. DIVISÃO DE DESPESAS DO CASAL
create table public.transaction_splits (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households(id) on delete cascade,
    transaction_id uuid not null references public.transactions(id) on delete cascade,
    user_id uuid not null references public.profiles(id),
    share_cents bigint not null check (share_cents >= 0),
    created_at timestamptz not null default now(),

    unique (transaction_id, user_id)
);

create index transaction_splits_household_idx
on public.transaction_splits(household_id);

create index transaction_splits_transaction_idx
on public.transaction_splits(transaction_id);

-- 5. VIEW DE SALDOS CALCULADOS EM TEMPO REAL (respeita RLS via security_invoker)
create or replace view public.account_balances
with (security_invoker = true) as
select
    a.id,
    a.household_id,
    a.name,
    a.type,
    a.initial_balance_cents,
    a.counts_towards_free_cash,
    a.is_archived,
    a.initial_balance_cents + coalesce((
        select sum(
            case
                when t.type = 'income' and t.account_id = a.id then t.amount_cents
                when t.type = 'expense' and t.account_id = a.id then -t.amount_cents
                when t.type = 'transfer' and t.account_id = a.id then -t.amount_cents
                when t.type = 'transfer' and t.destination_account_id = a.id then t.amount_cents
                else 0
            end
        )
        from public.transactions t
        where t.household_id = a.household_id
          and t.status = 'paid'
          and (t.account_id = a.id or t.destination_account_id = a.id)
    ), 0)::bigint as current_balance_cents
from public.accounts a;

-- 6. RPC: POPULAR CATEGORIAS PADRÃO EM PORTUGUÊS
create or replace function public.seed_default_categories(
    p_household_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid;
begin
    v_user_id := auth.uid();

    if v_user_id is null or not public.is_household_member(p_household_id) then
        raise exception 'Permissão negada';
    end if;

    insert into public.categories (household_id, name, type, icon, color, created_by)
    values
        (p_household_id, 'Moradia', 'expense', 'home', '#8b5cf6', v_user_id),
        (p_household_id, 'Mercado', 'expense', 'shopping-cart', '#10b981', v_user_id),
        (p_household_id, 'Alimentação', 'expense', 'utensils', '#f59e0b', v_user_id),
        (p_household_id, 'Transporte', 'expense', 'car', '#3b82f6', v_user_id),
        (p_household_id, 'Contas Fixas', 'expense', 'receipt', '#ef4444', v_user_id),
        (p_household_id, 'Saúde', 'expense', 'heart-pulse', '#ec4899', v_user_id),
        (p_household_id, 'Lazer', 'expense', 'gamepad-2', '#06b6d4', v_user_id),
        (p_household_id, 'Compras', 'expense', 'shopping-bag', '#f97316', v_user_id),
        (p_household_id, 'Outros Gastos', 'expense', 'circle-ellipsis', '#64748b', v_user_id),
        (p_household_id, 'Salário', 'income', 'wallet', '#22c55e', v_user_id),
        (p_household_id, 'Benefícios', 'income', 'credit-card', '#14b8a6', v_user_id),
        (p_household_id, 'Renda Extra', 'income', 'trending-up', '#84cc16', v_user_id),
        (p_household_id, 'Outras Entradas', 'income', 'plus-circle', '#64748b', v_user_id)
    on conflict do nothing;
end;
$$;

-- 7. RPC ATÔMICA: CRIAR TRANSAÇÃO + DIVISÃO DO CASAL (com proteção contra duplicidade)
create or replace function public.create_transaction(
    p_household_id uuid,
    p_type text,
    p_amount_cents bigint,
    p_account_id uuid,
    p_occurred_on date default current_date,
    p_description text default '',
    p_category_id uuid default null,
    p_destination_account_id uuid default null,
    p_paid_by uuid default null,
    p_ownership_type text default 'shared',
    p_status text default 'paid',
    p_idempotency_key uuid default null,
    p_splits jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid;
    v_paid_by uuid;
    v_tx_id uuid;
    v_members uuid[];
    v_member_count int;
    v_base_share bigint;
    v_remainder bigint;
    v_split_sum bigint;
    v_idx int;
    v_item jsonb;
begin
    v_user_id := auth.uid();

    if v_user_id is null or not public.is_household_member(p_household_id) then
        raise exception 'Permissão negada';
    end if;

    -- Idempotência: evita duplicar lançamento em clique duplo ou 4G instável
    if p_idempotency_key is not null then
        select t.id into v_tx_id
        from public.transactions t
        where t.household_id = p_household_id
          and t.idempotency_key = p_idempotency_key;

        if found then
            return v_tx_id;
        end if;
    end if;

    v_paid_by := coalesce(p_paid_by, v_user_id);

    insert into public.transactions (
        household_id,
        account_id,
        destination_account_id,
        category_id,
        type,
        amount_cents,
        description,
        occurred_on,
        paid_by,
        ownership_type,
        status,
        idempotency_key,
        created_by
    )
    values (
        p_household_id,
        p_account_id,
        p_destination_account_id,
        p_category_id,
        p_type,
        p_amount_cents,
        trim(coalesce(p_description, '')),
        coalesce(p_occurred_on, current_date),
        v_paid_by,
        case when p_type = 'transfer' then 'shared' else coalesce(p_ownership_type, 'shared') end,
        coalesce(p_status, 'paid'),
        p_idempotency_key,
        v_user_id
    )
    returning id into v_tx_id;

    -- Gera splits apenas para despesas
    if p_type = 'expense' then
        if p_splits is not null and jsonb_array_length(p_splits) > 0 then
            v_split_sum := 0;

            for v_item in select * from jsonb_array_elements(p_splits)
            loop
                if not exists (
                    select 1 from public.household_members hm
                    where hm.household_id = p_household_id
                      and hm.user_id = (v_item ->> 'user_id')::uuid
                ) then
                    raise exception 'Participante inválido na divisão da despesa';
                end if;

                v_split_sum := v_split_sum + (v_item ->> 'share_cents')::bigint;

                insert into public.transaction_splits (
                    household_id, transaction_id, user_id, share_cents
                )
                values (
                    p_household_id,
                    v_tx_id,
                    (v_item ->> 'user_id')::uuid,
                    (v_item ->> 'share_cents')::bigint
                );
            end loop;

            if v_split_sum <> p_amount_cents then
                raise exception 'A soma da divisão deve ser igual ao valor total da despesa';
            end if;

        elsif p_ownership_type = 'individual' then
            insert into public.transaction_splits (
                household_id, transaction_id, user_id, share_cents
            )
            values (p_household_id, v_tx_id, v_paid_by, p_amount_cents);

        else
            -- Divisão igualitária (50/50 entre os membros; centavo de sobra fica com quem pagou)
            select array_agg(hm.user_id order by (hm.user_id = v_paid_by) desc, hm.joined_at asc)
            into v_members
            from public.household_members hm
            where hm.household_id = p_household_id;

            v_member_count := array_length(v_members, 1);
            v_base_share := p_amount_cents / v_member_count;
            v_remainder := p_amount_cents % v_member_count;

            for v_idx in 1..v_member_count loop
                insert into public.transaction_splits (
                    household_id, transaction_id, user_id, share_cents
                )
                values (
                    p_household_id,
                    v_tx_id,
                    v_members[v_idx],
                    v_base_share + case when v_idx <= v_remainder then 1 else 0 end
                );
            end loop;
        end if;
    end if;

    return v_tx_id;
end;
$$;

-- 8. ROW LEVEL SECURITY (RLS)
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_splits enable row level security;

-- 9. PERMISSÕES
revoke all on public.accounts from public, anon, authenticated;
revoke all on public.categories from public, anon, authenticated;
revoke all on public.transactions from public, anon, authenticated;
revoke all on public.transaction_splits from public, anon, authenticated;
revoke all on public.account_balances from public, anon, authenticated;

grant select, insert, update, delete on public.accounts to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
grant select, insert, update, delete on public.transaction_splits to authenticated;
grant select on public.account_balances to authenticated;

-- 10. POLÍTICAS RLS (isoladas por household_id)
create policy "accounts_household_all"
on public.accounts for all to authenticated
using ((select public.is_household_member(household_id)))
with check ((select public.is_household_member(household_id)));

create policy "categories_household_all"
on public.categories for all to authenticated
using ((select public.is_household_member(household_id)))
with check ((select public.is_household_member(household_id)));

create policy "transactions_household_all"
on public.transactions for all to authenticated
using ((select public.is_household_member(household_id)))
with check ((select public.is_household_member(household_id)));

create policy "splits_household_all"
on public.transaction_splits for all to authenticated
using ((select public.is_household_member(household_id)))
with check ((select public.is_household_member(household_id)));

-- 11. PERMISSÕES DAS FUNÇÕES
revoke all on function public.validate_transaction_integrity() from public, anon, authenticated;
revoke all on function public.seed_default_categories(uuid) from public, anon;
revoke all on function public.create_transaction(uuid, text, bigint, uuid, date, text, uuid, uuid, uuid, text, text, uuid, jsonb) from public, anon;

grant execute on function public.seed_default_categories(uuid) to authenticated;
grant execute on function public.create_transaction(uuid, text, bigint, uuid, date, text, uuid, uuid, uuid, text, text, uuid, jsonb) to authenticated;