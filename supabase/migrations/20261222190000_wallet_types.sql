-- Separate main-account money from meal/food benefit balances.
alter table public.accounts
    add column initial_benefit_balance_cents bigint not null default 0;

alter table public.transactions
    add column wallet_type text not null default 'main'
        check (wallet_type in ('main', 'benefit'));

alter table public.recurring_items
    add column wallet_type text not null default 'main'
        check (wallet_type in ('main', 'benefit'));

alter table public.recurring_items
    add constraint recurring_items_emergency_fund_main_wallet
    check (kind <> 'emergency_fund' or wallet_type = 'main');

create index transactions_household_wallet_date_idx
    on public.transactions(household_id, wallet_type, occurred_on desc);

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
    a.initial_benefit_balance_cents + coalesce((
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
          and t.wallet_type = 'benefit'
          and (t.account_id = a.id or t.destination_account_id = a.id)
    ), 0)::bigint as current_benefit_balance_cents
from public.accounts a;

-- Reuse the existing permission checks, idempotency, and expense splitting logic.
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
declare
    v_tx_id uuid;
    v_existing_wallet_type text;
begin
    if auth.uid() is null
       or not public.has_household_permission(p_household_id, 'create_transactions') then
        raise exception 'Você não tem permissão para registrar lançamentos';
    end if;

    if p_wallet_type is null or p_wallet_type not in ('main', 'benefit') then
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

    v_tx_id := public.create_transaction(
        p_household_id,
        p_type,
        p_amount_cents,
        p_account_id,
        p_occurred_on,
        p_description,
        p_category_id,
        p_destination_account_id,
        p_paid_by,
        p_ownership_type,
        p_status,
        p_idempotency_key,
        p_splits
    );

    update public.transactions
    set wallet_type = p_wallet_type
    where id = v_tx_id
      and household_id = p_household_id;

    if not found then
        raise exception 'Não foi possível aplicar a carteira ao lançamento';
    end if;

    return v_tx_id;
end;
$$;

-- Keep the existing versioned recurrence workflow and apply the wallet atomically.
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
begin
    if p_wallet_type is null or p_wallet_type not in ('main', 'benefit') then
        raise exception 'Carteira inválida';
    end if;

    if p_kind = 'emergency_fund' and p_wallet_type <> 'main' then
        raise exception 'A reserva de emergência deve usar a Conta / Salário';
    end if;

    v_item_id := public.save_recurring_item(
        p_household_id,
        p_item_id,
        p_effective_month,
        p_kind,
        p_description,
        p_amount_cents,
        p_category_id,
        p_due_day,
        p_duration_months
    );

    update public.recurring_items
    set wallet_type = p_wallet_type
    where id = v_item_id
      and household_id = p_household_id;

    if not found then
        raise exception 'Não foi possível aplicar a carteira ao item recorrente';
    end if;

    return v_item_id;
end;
$$;

revoke all on function public.create_wallet_transaction(
    uuid, text, text, bigint, uuid, date, text, uuid, uuid, uuid, text, text, uuid, jsonb
) from public, anon;
revoke all on function public.save_wallet_recurring_item(
    uuid, uuid, date, text, text, bigint, uuid, smallint, integer, text
) from public, anon;

grant execute on function public.create_wallet_transaction(
    uuid, text, text, bigint, uuid, date, text, uuid, uuid, uuid, text, text, uuid, jsonb
) to authenticated;
grant execute on function public.save_wallet_recurring_item(
    uuid, uuid, date, text, text, bigint, uuid, smallint, integer, text
) to authenticated;
