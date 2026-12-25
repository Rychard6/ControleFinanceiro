-- Split the former combined benefit balance into VA and VR without changing cents.
alter table public.accounts
    add column if not exists initial_va_balance_cents bigint not null default 0,
    add column if not exists initial_vr_balance_cents bigint not null default 0;

update public.accounts
set initial_va_balance_cents = initial_benefit_balance_cents
where initial_va_balance_cents = 0;

create or replace function public.sync_legacy_benefit_balance()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if tg_op = 'INSERT' then
        if new.initial_va_balance_cents = 0 then
            new.initial_va_balance_cents := new.initial_benefit_balance_cents;
        elsif new.initial_benefit_balance_cents = 0 then
            new.initial_benefit_balance_cents := new.initial_va_balance_cents;
        end if;
        return new;
    end if;

    if new.initial_benefit_balance_cents is distinct from old.initial_benefit_balance_cents
       and new.initial_va_balance_cents is not distinct from old.initial_va_balance_cents then
        new.initial_va_balance_cents := new.initial_benefit_balance_cents;
    elsif new.initial_va_balance_cents is distinct from old.initial_va_balance_cents
       and new.initial_benefit_balance_cents is not distinct from old.initial_benefit_balance_cents then
        new.initial_benefit_balance_cents := new.initial_va_balance_cents;
    end if;

    return new;
end;
$$;

drop trigger if exists accounts_sync_legacy_benefit_balance on public.accounts;
create trigger accounts_sync_legacy_benefit_balance
before insert or update of initial_benefit_balance_cents, initial_va_balance_cents
on public.accounts
for each row
execute function public.sync_legacy_benefit_balance();

alter table public.transactions
    drop constraint if exists transactions_wallet_type_check;
alter table public.recurring_items
    drop constraint if exists recurring_items_wallet_type_check;

update public.transactions
set wallet_type = 'va'
where wallet_type = 'benefit';
update public.recurring_items
set wallet_type = 'va'
where wallet_type = 'benefit';
update public.recurring_items
set wallet_type = 'main'
where kind = 'expense'
  and wallet_type <> 'main';

alter table public.transactions
    add constraint transactions_wallet_type_check
    check (wallet_type in ('main', 'va', 'vr'));
alter table public.recurring_items
    add constraint recurring_items_wallet_type_check
    check (wallet_type in ('main', 'va', 'vr'));

alter table public.categories
    add column if not exists allowed_wallets text[] not null default array['main']::text[];

update public.categories
set allowed_wallets = case
    when lower(trim(name)) = any(array['mercado', 'supermercado', 'feira', 'alimentação', 'alimentacao']::text[])
        then array['main', 'va']::text[]
    when lower(trim(name)) = any(array['restaurante', 'lanche', 'ifood', 'delivery', 'refeição', 'refeicao']::text[])
        then array['main', 'vr']::text[]
    else array['main']::text[]
end
where type = 'expense';

alter table public.categories
    drop constraint if exists categories_allowed_wallets_check;
alter table public.categories
    add constraint categories_allowed_wallets_check
    check (
        cardinality(allowed_wallets) > 0
        and allowed_wallets <@ array['main', 'va', 'vr']::text[]
    );

alter table public.recurring_items
    add column if not exists is_paused boolean not null default false;

alter table public.recurring_items
    drop constraint if exists recurring_items_emergency_fund_main_wallet;
alter table public.recurring_items
    add constraint recurring_items_emergency_fund_main_wallet
    check (kind <> 'emergency_fund' or wallet_type = 'main');
alter table public.recurring_items
    drop constraint if exists recurring_items_fixed_expenses_main_wallet;
alter table public.recurring_items
    add constraint recurring_items_fixed_expenses_main_wallet
    check (kind <> 'expense' or wallet_type = 'main');

create index if not exists transactions_household_wallet_date_idx
    on public.transactions(household_id, wallet_type, occurred_on desc);

create unique index if not exists categories_id_household_uidx
    on public.categories(id, household_id);

create table if not exists public.spending_limits (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households(id) on delete cascade,
    wallet_type text not null check (wallet_type in ('main', 'va', 'vr')),
    category_id uuid,
    amount_cents bigint not null check (amount_cents > 0),
    is_active boolean not null default true,
    created_by uuid not null default auth.uid() references public.profiles(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint spending_limits_category_household_fkey
        foreign key (category_id, household_id)
        references public.categories(id, household_id)
        on delete cascade
);

create unique index if not exists spending_limits_scope_uidx
    on public.spending_limits(household_id, wallet_type, coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists spending_limits_household_idx
    on public.spending_limits(household_id, is_active);

drop trigger if exists spending_limits_updated_at on public.spending_limits;
create trigger spending_limits_updated_at
before update on public.spending_limits
for each row execute function public.set_updated_at();

create or replace function public.validate_spending_limit_category()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    v_allowed_wallets text[];
begin
    if new.category_id is null then
        return new;
    end if;

    select c.allowed_wallets into v_allowed_wallets
    from public.categories c
    where c.id = new.category_id
      and c.household_id = new.household_id
      and c.type = 'expense';

    if not found or not new.wallet_type = any(v_allowed_wallets) then
        raise exception 'A categoria selecionada não permite esta carteira';
    end if;
    return new;
end;
$$;

drop trigger if exists spending_limits_validate_category on public.spending_limits;
create trigger spending_limits_validate_category
before insert or update of category_id, household_id, wallet_type
on public.spending_limits
for each row execute function public.validate_spending_limit_category();

create table if not exists public.goals (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households(id) on delete cascade,
    title text not null check (length(trim(title)) > 0),
    icon text not null default 'target',
    color text not null default '#22c55e',
    target_amount_cents bigint not null check (target_amount_cents > 0),
    monthly_target_cents bigint check (monthly_target_cents is null or monthly_target_cents > 0),
    target_date date,
    is_completed boolean not null default false,
    wallet_type text not null default 'main' check (wallet_type = 'main'),
    created_by uuid not null default auth.uid() references public.profiles(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index if not exists goals_id_household_uidx on public.goals(id, household_id);
create index if not exists goals_household_idx on public.goals(household_id, is_completed);

drop trigger if exists goals_updated_at on public.goals;
create trigger goals_updated_at
before update on public.goals
for each row execute function public.set_updated_at();

create table if not exists public.goal_contributions (
    id uuid primary key default gen_random_uuid(),
    goal_id uuid not null,
    household_id uuid not null references public.households(id) on delete cascade,
    amount_cents bigint not null check (amount_cents > 0),
    occurred_on date not null default current_date,
    note text not null default '',
    created_by uuid not null default auth.uid() references public.profiles(id),
    wallet_type text not null default 'main' check (wallet_type = 'main'),
    created_at timestamptz not null default now(),
    constraint goal_contributions_goal_household_fkey
        foreign key (goal_id, household_id)
        references public.goals(id, household_id)
        on delete cascade
);

create index if not exists goal_contributions_household_date_idx
    on public.goal_contributions(household_id, occurred_on desc);
create index if not exists goal_contributions_goal_date_idx
    on public.goal_contributions(goal_id, occurred_on desc);

create table if not exists public.recurring_occurrences (
    id uuid primary key default gen_random_uuid(),
    recurring_item_id uuid not null references public.recurring_items(id) on delete cascade,
    household_id uuid not null references public.households(id) on delete cascade,
    competence_month date not null check (extract(day from competence_month) = 1),
    due_on date not null,
    status text not null default 'planned'
        check (status in ('planned', 'paused', 'completed', 'skipped')),
    transaction_id uuid unique references public.transactions(id) on delete set null,
    created_at timestamptz not null default now(),
    unique (recurring_item_id, competence_month)
);

create index if not exists recurring_occurrences_household_month_idx
    on public.recurring_occurrences(household_id, competence_month);

alter table public.spending_limits enable row level security;
alter table public.goals enable row level security;
alter table public.goal_contributions enable row level security;
alter table public.recurring_occurrences enable row level security;

revoke all on public.spending_limits, public.goals, public.goal_contributions, public.recurring_occurrences
    from public, anon, authenticated;
grant select, insert, update, delete on public.spending_limits, public.goals, public.goal_contributions to authenticated;
grant select on public.recurring_occurrences to authenticated;

drop policy if exists spending_limits_select_member on public.spending_limits;
create policy spending_limits_select_member on public.spending_limits
for select to authenticated
using ((select public.is_household_member(household_id)));

drop policy if exists spending_limits_manage_admin on public.spending_limits;
create policy spending_limits_manage_admin on public.spending_limits
for all to authenticated
using ((select public.has_household_permission(household_id, 'manage_balance')))
with check ((select public.has_household_permission(household_id, 'manage_balance')));

drop policy if exists goals_household_all on public.goals;
create policy goals_household_all on public.goals
for all to authenticated
using ((select public.is_household_member(household_id)))
with check ((select public.is_household_member(household_id)));

drop policy if exists goal_contributions_select_member on public.goal_contributions;
create policy goal_contributions_select_member on public.goal_contributions
for select to authenticated
using ((select public.is_household_member(household_id)));

drop policy if exists goal_contributions_insert_member on public.goal_contributions;
create policy goal_contributions_insert_member on public.goal_contributions
for insert to authenticated
with check (
    (select public.is_household_member(household_id))
    and created_by = (select auth.uid())
);

drop policy if exists goal_contributions_manage_author on public.goal_contributions;
create policy goal_contributions_manage_author on public.goal_contributions
for update to authenticated
using (
    created_by = (select auth.uid())
    and (select public.is_household_member(household_id))
)
with check (
    created_by = (select auth.uid())
    and (select public.is_household_member(household_id))
);

drop policy if exists goal_contributions_delete_author on public.goal_contributions;
create policy goal_contributions_delete_author on public.goal_contributions
for delete to authenticated
using (
    created_by = (select auth.uid())
    and (select public.is_household_member(household_id))
);

drop policy if exists recurring_occurrences_select_member on public.recurring_occurrences;
create policy recurring_occurrences_select_member on public.recurring_occurrences
for select to authenticated
using ((select public.is_household_member(household_id)));

create or replace function public.sync_recurring_occurrences()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.is_paused is distinct from old.is_paused then
        update public.recurring_occurrences
        set status = case when new.is_paused then 'paused' else 'planned' end
        where recurring_item_id = new.id
          and status = case when new.is_paused then 'planned' else 'paused' end
          and transaction_id is null;
    end if;

    if new.ends_on is distinct from old.ends_on and new.ends_on is not null then
        update public.recurring_occurrences
        set status = 'skipped'
        where recurring_item_id = new.id
          and competence_month > new.ends_on
          and status in ('planned', 'paused')
          and transaction_id is null;
    end if;
    return new;
end;
$$;

drop trigger if exists recurring_items_sync_occurrences on public.recurring_items;
create trigger recurring_items_sync_occurrences
after update of is_paused, ends_on on public.recurring_items
for each row execute function public.sync_recurring_occurrences();

create or replace function public.materialize_recurring_occurrences(
    p_household_id uuid,
    p_competence_month date
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_inserted integer;
begin
    if auth.uid() is null or not public.is_household_member(p_household_id) then
        raise exception 'Ambiente não encontrado ou sem permissão';
    end if;
    if p_competence_month is null or extract(day from p_competence_month) <> 1 then
        raise exception 'Informe o primeiro dia do mês de competência';
    end if;

    insert into public.recurring_occurrences (
        recurring_item_id, household_id, competence_month, due_on
    )
    select
        ri.id,
        ri.household_id,
        p_competence_month,
        p_competence_month + least(
            ri.due_day,
            extract(day from (p_competence_month + interval '1 month' - interval '1 day'))::integer
        ) - 1
    from public.recurring_items ri
    where ri.household_id = p_household_id
      and not ri.is_paused
      and ri.starts_on <= p_competence_month
      and (ri.ends_on is null or ri.ends_on >= p_competence_month)
      and (
          ri.duration_months is null
          or (ri.starts_on + make_interval(months => ri.duration_months - 1))::date >= p_competence_month
      )
    on conflict (recurring_item_id, competence_month) do nothing;

    get diagnostics v_inserted = row_count;
    return v_inserted;
end;
$$;

create or replace function public.set_recurring_item_paused(
    p_item_id uuid,
    p_paused boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_household_id uuid;
begin
    select ri.household_id into v_household_id
    from public.recurring_items ri
    where ri.id = p_item_id;

    if v_household_id is null
       or not public.has_household_permission(v_household_id, 'edit_transactions') then
        raise exception 'Item recorrente não encontrado ou sem permissão';
    end if;

    update public.recurring_items
    set is_paused = p_paused
    where id = p_item_id
      and household_id = v_household_id;
end;
$$;

create or replace function public.validate_transaction_integrity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    v_cat_type text;
    v_allowed_wallets text[];
    v_category_name text;
begin
    if not exists (
        select 1 from public.accounts a
        where a.id = new.account_id and a.household_id = new.household_id
    ) then
        raise exception 'Conta de origem não pertence a este ambiente';
    end if;

    if new.destination_account_id is not null and not exists (
        select 1 from public.accounts a
        where a.id = new.destination_account_id and a.household_id = new.household_id
    ) then
        raise exception 'Conta de destino não pertence a este ambiente';
    end if;

    if new.category_id is not null then
        select c.type, c.allowed_wallets, lower(trim(c.name))
        into v_cat_type, v_allowed_wallets, v_category_name
        from public.categories c
        where c.id = new.category_id and c.household_id = new.household_id;

        if not found then
            raise exception 'Categoria não pertence a este ambiente';
        end if;
        if v_cat_type <> new.type then
            raise exception 'Tipo da categoria incompatível com o tipo do lançamento';
        end if;
        if not new.wallet_type = any(v_allowed_wallets) then
            raise exception 'A categoria selecionada não permite esta carteira';
        end if;
        if new.type = 'expense'
           and new.wallet_type <> 'main'
           and (
               v_category_name = any(array[
                   'moradia', 'água', 'agua', 'luz', 'energia', 'internet',
                   'transporte', 'saúde', 'saude', 'contas fixas', 'prestação',
                   'prestacao', 'aluguel'
               ]::text[])
               or v_category_name like '%prestação%'
               or v_category_name like '%prestacao%'
               or v_category_name like '%moradia%'
               or v_category_name like '%aluguel%'
           ) then
            raise exception 'Contas da casa devem ser pagas com Dinheiro em Conta';
        end if;
    end if;

    if not exists (
        select 1 from public.household_members hm
        where hm.household_id = new.household_id and hm.user_id = new.paid_by
    ) then
        raise exception 'Pagador não pertence a este ambiente';
    end if;
    return new;
end;
$$;

create or replace function public.seed_default_categories(p_household_id uuid)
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

    insert into public.categories (
        household_id, name, type, icon, color, allowed_wallets, created_by
    )
    values
        (p_household_id, 'Moradia', 'expense', 'home', '#8b5cf6', array['main'], v_user_id),
        (p_household_id, 'Mercado', 'expense', 'shopping-cart', '#10b981', array['main', 'va'], v_user_id),
        (p_household_id, 'Alimentação', 'expense', 'utensils', '#f59e0b', array['main', 'va'], v_user_id),
        (p_household_id, 'Restaurante', 'expense', 'utensils', '#f97316', array['main', 'vr'], v_user_id),
        (p_household_id, 'Lanche', 'expense', 'utensils', '#fb923c', array['main', 'vr'], v_user_id),
        (p_household_id, 'Transporte', 'expense', 'car', '#3b82f6', array['main'], v_user_id),
        (p_household_id, 'Contas Fixas', 'expense', 'receipt', '#ef4444', array['main'], v_user_id),
        (p_household_id, 'Saúde', 'expense', 'heart-pulse', '#ec4899', array['main'], v_user_id),
        (p_household_id, 'Lazer', 'expense', 'gamepad-2', '#06b6d4', array['main'], v_user_id),
        (p_household_id, 'Compras', 'expense', 'shopping-bag', '#f97316', array['main'], v_user_id),
        (p_household_id, 'Outros Gastos', 'expense', 'circle-ellipsis', '#64748b', array['main'], v_user_id),
        (p_household_id, 'Salário', 'income', 'wallet', '#22c55e', array['main'], v_user_id),
        (p_household_id, 'Benefícios', 'income', 'credit-card', '#14b8a6', array['main', 'va', 'vr'], v_user_id),
        (p_household_id, 'Renda Extra', 'income', 'trending-up', '#84cc16', array['main'], v_user_id),
        (p_household_id, 'Outras Entradas', 'income', 'plus-circle', '#64748b', array['main'], v_user_id)
    on conflict do nothing;
end;
$$;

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
          and t.wallet_type = 'main'
          and (t.account_id = a.id or t.destination_account_id = a.id)
    ), 0)::bigint as current_balance_cents,
    a.initial_benefit_balance_cents,
    a.initial_va_balance_cents + coalesce((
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
          and t.wallet_type = 'va'
          and (t.account_id = a.id or t.destination_account_id = a.id)
    ), 0)::bigint as current_benefit_balance_cents,
    a.initial_va_balance_cents,
    a.initial_vr_balance_cents,
    a.initial_va_balance_cents + coalesce((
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
          and t.wallet_type = 'va'
          and (t.account_id = a.id or t.destination_account_id = a.id)
    ), 0)::bigint as current_va_balance_cents,
    a.initial_vr_balance_cents + coalesce((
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
          and t.wallet_type = 'vr'
          and (t.account_id = a.id or t.destination_account_id = a.id)
    ), 0)::bigint as current_vr_balance_cents
from public.accounts a;

create or replace function public.create_transaction_with_wallet(
    p_household_id uuid,
    p_type text,
    p_amount_cents bigint,
    p_account_id uuid,
    p_occurred_on date,
    p_description text,
    p_category_id uuid,
    p_destination_account_id uuid,
    p_paid_by uuid,
    p_ownership_type text,
    p_status text,
    p_idempotency_key uuid,
    p_splits jsonb,
    p_wallet_type text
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
    v_existing_wallet_type text;
    v_members uuid[];
    v_member_count integer;
    v_base_share bigint;
    v_remainder bigint;
    v_split_sum bigint;
    v_idx integer;
    v_item jsonb;
begin
    v_user_id := auth.uid();
    if v_user_id is null
       or not public.has_household_permission(p_household_id, 'create_transactions') then
        raise exception 'Você não tem permissão para registrar lançamentos';
    end if;
    if p_wallet_type is null or p_wallet_type not in ('main', 'va', 'vr') then
        raise exception 'Carteira inválida';
    end if;

    if p_idempotency_key is not null then
        select t.id, t.wallet_type
        into v_tx_id, v_existing_wallet_type
        from public.transactions t
        where t.household_id = p_household_id
          and t.idempotency_key = p_idempotency_key;
        if found then
            if v_existing_wallet_type <> p_wallet_type then
                raise exception 'Chave de idempotência já usada em outra carteira';
            end if;
            return v_tx_id;
        end if;
    end if;

    v_paid_by := coalesce(p_paid_by, v_user_id);
    insert into public.transactions (
        household_id, account_id, destination_account_id, category_id,
        type, amount_cents, description, occurred_on, paid_by,
        ownership_type, status, idempotency_key, created_by, wallet_type
    )
    values (
        p_household_id, p_account_id, p_destination_account_id, p_category_id,
        p_type, p_amount_cents, trim(coalesce(p_description, '')),
        coalesce(p_occurred_on, current_date), v_paid_by,
        case when p_type = 'transfer' then 'shared' else coalesce(p_ownership_type, 'shared') end,
        coalesce(p_status, 'paid'), p_idempotency_key, v_user_id, p_wallet_type
    )
    on conflict (household_id, idempotency_key)
        where idempotency_key is not null
        do nothing
    returning id into v_tx_id;

    if v_tx_id is null and p_idempotency_key is not null then
        select t.id, t.wallet_type
        into v_tx_id, v_existing_wallet_type
        from public.transactions t
        where t.household_id = p_household_id
          and t.idempotency_key = p_idempotency_key;
        if not found then
            raise exception 'Não foi possível confirmar o lançamento idempotente';
        end if;
        if v_existing_wallet_type <> p_wallet_type then
            raise exception 'Chave de idempotência já usada em outra carteira';
        end if;
        return v_tx_id;
    end if;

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
                    p_household_id, v_tx_id, (v_item ->> 'user_id')::uuid,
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
                    p_household_id, v_tx_id, v_members[v_idx],
                    v_base_share + case when v_idx <= v_remainder then 1 else 0 end
                );
            end loop;
        end if;
    end if;
    return v_tx_id;
end;
$$;

create or replace function public.create_wallet_transaction(
    p_household_id uuid,
    p_wallet_type text,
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
begin
    if auth.uid() is null
       or not public.has_household_permission(p_household_id, 'create_transactions') then
        raise exception 'Você não tem permissão para registrar lançamentos';
    end if;
    if p_wallet_type is null or p_wallet_type not in ('main', 'va', 'vr') then
        raise exception 'Carteira inválida';
    end if;

    return public.create_transaction_with_wallet(
        p_household_id, p_type, p_amount_cents, p_account_id, p_occurred_on,
        p_description, p_category_id, p_destination_account_id, p_paid_by,
        p_ownership_type, p_status, p_idempotency_key, p_splits, p_wallet_type
    );
end;
$$;

create or replace function public.save_wallet_recurring_item(
    p_household_id uuid,
    p_item_id uuid,
    p_effective_month date,
    p_kind text,
    p_description text,
    p_amount_cents bigint,
    p_category_id uuid,
    p_due_day smallint,
    p_duration_months integer,
    p_wallet_type text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_item_id uuid;
    v_allowed_wallets text[];
begin
    if p_wallet_type is null or p_wallet_type not in ('main', 'va', 'vr') then
        raise exception 'Carteira inválida';
    end if;
    if p_kind in ('expense', 'emergency_fund') and p_wallet_type <> 'main' then
        raise exception 'Despesas fixas e reserva de emergência devem usar Dinheiro em Conta';
    end if;
    if p_kind = 'emergency_fund' and p_category_id is not null then
        raise exception 'A reserva de emergência não usa categoria';
    end if;

    if p_category_id is not null then
        select c.allowed_wallets into v_allowed_wallets
        from public.categories c
        where c.id = p_category_id
          and c.household_id = p_household_id
          and c.type = p_kind;
        if not found then
            raise exception 'Categoria não pertence a este ambiente ou tipo de item';
        end if;
        if not p_wallet_type = any(v_allowed_wallets) then
            raise exception 'A categoria selecionada não permite esta carteira';
        end if;
    end if;

    v_item_id := public.save_recurring_item(
        p_household_id, p_item_id, p_effective_month, p_kind,
        p_description, p_amount_cents, p_category_id, p_due_day, p_duration_months
    );

    update public.recurring_items
    set wallet_type = p_wallet_type
    where id = v_item_id and household_id = p_household_id;
    if not found then
        raise exception 'Não foi possível aplicar a carteira ao item recorrente';
    end if;
    return v_item_id;
end;
$$;

create or replace function public.restore_household_backup(
    p_household_id uuid,
    p_payload jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_imported integer := 0;
    v_rows integer;
    v_key text;
begin
    if auth.uid() is null or not public.is_household_admin(p_household_id) then
        raise exception 'Somente o administrador pode restaurar um backup';
    end if;
    if jsonb_typeof(p_payload) <> 'object'
       or p_payload->>'version' <> '1'
       or p_payload->>'household_id' <> p_household_id::text
       or octet_length(p_payload::text) > 20000000 then
        raise exception 'Arquivo de backup inválido, incompatível ou de outro ambiente';
    end if;
    foreach v_key in array array[
        'accounts', 'categories', 'transactions', 'transaction_splits',
        'recurring_items', 'spending_limits', 'goals', 'goal_contributions',
        'recurring_occurrences'
    ] loop
        if jsonb_typeof(p_payload->v_key) is distinct from 'array'
           or jsonb_array_length(p_payload->v_key) > 10000 then
            raise exception 'O backup contém uma coleção inválida: %', v_key;
        end if;
    end loop;

    insert into public.accounts
    select r.* from jsonb_populate_recordset(null::public.accounts, p_payload->'accounts') r
    where r.household_id = p_household_id on conflict do nothing;
    get diagnostics v_rows = row_count; v_imported := v_imported + v_rows;

    insert into public.categories
    select r.* from jsonb_populate_recordset(null::public.categories, p_payload->'categories') r
    where r.household_id = p_household_id on conflict do nothing;
    get diagnostics v_rows = row_count; v_imported := v_imported + v_rows;

    insert into public.transactions
    select r.* from jsonb_populate_recordset(null::public.transactions, p_payload->'transactions') r
    where r.household_id = p_household_id on conflict do nothing;
    get diagnostics v_rows = row_count; v_imported := v_imported + v_rows;

    insert into public.transaction_splits
    select r.* from jsonb_populate_recordset(null::public.transaction_splits, p_payload->'transaction_splits') r
    where r.household_id = p_household_id on conflict do nothing;
    get diagnostics v_rows = row_count; v_imported := v_imported + v_rows;

    insert into public.recurring_items
    select r.* from jsonb_populate_recordset(null::public.recurring_items, p_payload->'recurring_items') r
    where r.household_id = p_household_id on conflict do nothing;
    get diagnostics v_rows = row_count; v_imported := v_imported + v_rows;

    insert into public.spending_limits
    select r.* from jsonb_populate_recordset(null::public.spending_limits, p_payload->'spending_limits') r
    where r.household_id = p_household_id on conflict do nothing;
    get diagnostics v_rows = row_count; v_imported := v_imported + v_rows;

    insert into public.goals
    select r.* from jsonb_populate_recordset(null::public.goals, p_payload->'goals') r
    where r.household_id = p_household_id on conflict do nothing;
    get diagnostics v_rows = row_count; v_imported := v_imported + v_rows;

    insert into public.goal_contributions
    select r.* from jsonb_populate_recordset(null::public.goal_contributions, p_payload->'goal_contributions') r
    where r.household_id = p_household_id on conflict do nothing;
    get diagnostics v_rows = row_count; v_imported := v_imported + v_rows;

    insert into public.recurring_occurrences
    select r.* from jsonb_populate_recordset(null::public.recurring_occurrences, p_payload->'recurring_occurrences') r
    where r.household_id = p_household_id on conflict do nothing;
    get diagnostics v_rows = row_count; v_imported := v_imported + v_rows;

    return v_imported;
end;
$$;

do $$
declare
    v_table text;
begin
    if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
        foreach v_table in array array[
            'accounts', 'categories', 'transactions', 'recurring_items',
            'recurring_occurrences', 'spending_limits', 'goals', 'goal_contributions'
        ] loop
            if not exists (
                select 1
                from pg_catalog.pg_publication_tables
                where pubname = 'supabase_realtime'
                  and schemaname = 'public'
                  and tablename = v_table
            ) then
                execute format('alter publication supabase_realtime add table public.%I', v_table);
            end if;
        end loop;
    end if;
end;
$$;

revoke all on function public.create_wallet_transaction(uuid, text, text, bigint, uuid, date, text, uuid, uuid, uuid, text, text, uuid, jsonb) from public, anon;
revoke all on function public.create_transaction_with_wallet(uuid, text, bigint, uuid, date, text, uuid, uuid, uuid, text, text, uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.save_wallet_recurring_item(uuid, uuid, date, text, text, bigint, uuid, smallint, integer, text) from public, anon;
revoke all on function public.materialize_recurring_occurrences(uuid, date) from public, anon;
revoke all on function public.set_recurring_item_paused(uuid, boolean) from public, anon;
revoke all on function public.restore_household_backup(uuid, jsonb) from public, anon;
revoke all on function public.validate_spending_limit_category() from public, anon, authenticated;

grant execute on function public.create_wallet_transaction(uuid, text, text, bigint, uuid, date, text, uuid, uuid, uuid, text, text, uuid, jsonb) to authenticated;
grant execute on function public.save_wallet_recurring_item(uuid, uuid, date, text, text, bigint, uuid, smallint, integer, text) to authenticated;
grant execute on function public.materialize_recurring_occurrences(uuid, date) to authenticated;
grant execute on function public.set_recurring_item_paused(uuid, boolean) to authenticated;
grant execute on function public.restore_household_backup(uuid, jsonb) to authenticated;
