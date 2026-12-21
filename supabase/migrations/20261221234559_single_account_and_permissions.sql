-- =====================================================
-- Fase 2.1: Conta única automática + 1 Admin + Permissões configuráveis
-- =====================================================

-- 1. COLUNAS DE PERMISSÃO PARA MEMBRO (ESPOSA)
alter table public.household_members
    add column if not exists can_create_transactions boolean not null default true,
    add column if not exists can_edit_transactions boolean not null default false,
    add column if not exists can_manage_categories boolean not null default false,
    add column if not exists can_manage_balance boolean not null default false;

-- Garante que apenas quem criou o ambiente seja admin; demais viram member
update public.household_members hm
set role = 'member'
from public.households h
where hm.household_id = h.id
  and hm.user_id <> h.created_by;

-- 2. ATUALIZA ACEITAÇÃO DE CONVITE PARA ENTRAR COMO 'member' (NÃO ADMIN)
create or replace function public.accept_household_invite(
    p_token text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid;
    v_email text;
    v_token_hash bytea;
    v_household_id uuid;
    v_invite public.household_invites%rowtype;
begin
    v_user_id := auth.uid();

    if v_user_id is null then
        raise exception 'Autenticação necessária';
    end if;

    v_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));

    if v_email = '' then
        raise exception 'E-mail não encontrado';
    end if;

    v_token_hash := extensions.digest(
        convert_to(coalesce(p_token, ''), 'UTF8'),
        'sha256'
    );

    select hi.household_id
    into v_household_id
    from public.household_invites hi
    where hi.token_hash = v_token_hash;

    if not found then
        raise exception 'Convite inválido ou expirado';
    end if;

    perform 1
    from public.households h
    where h.id = v_household_id
    for update;

    select *
    into v_invite
    from public.household_invites hi
    where hi.token_hash = v_token_hash
      and hi.accepted_at is null
      and hi.revoked_at is null
      and hi.expires_at > now()
      and hi.invited_email = v_email
    for update;

    if not found then
        raise exception 'Convite inválido ou expirado';
    end if;

    if (
        select count(*)
        from public.household_members hm
        where hm.household_id = v_invite.household_id
    ) >= 2 then
        raise exception 'Ambiente já possui dois participantes';
    end if;

    if exists (
        select 1
        from public.household_members hm
        where hm.user_id = v_user_id
    ) then
        raise exception 'Usuário já possui ambiente financeiro';
    end if;

    insert into public.household_members (
        household_id,
        user_id,
        role,
        can_create_transactions,
        can_edit_transactions,
        can_manage_categories,
        can_manage_balance
    )
    values (
        v_invite.household_id,
        v_user_id,
        'member',
        true,
        false,
        false,
        false
    );

    update public.household_invites
    set accepted_at = now()
    where id = v_invite.id;

    update public.household_invites
    set revoked_at = now(),
        revoked_by = v_user_id
    where household_id = v_invite.household_id
      and id <> v_invite.id
      and accepted_at is null
      and revoked_at is null;

    return v_invite.household_id;
end;
$$;

-- 3. FUNÇÃO DE VERIFICAÇÃO DE PERMISSÃO (Admin sempre tem acesso total)
create or replace function public.has_household_permission(
    p_household_id uuid,
    p_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.household_members hm
        where hm.household_id = p_household_id
          and hm.user_id = (select auth.uid())
          and (
              hm.role = 'admin'
              or (p_permission = 'create_transactions' and hm.can_create_transactions)
              or (p_permission = 'edit_transactions' and hm.can_edit_transactions)
              or (p_permission = 'manage_categories' and hm.can_manage_categories)
              or (p_permission = 'manage_balance' and hm.can_manage_balance)
          )
    );
$$;

-- 4. RPC: ADMIN LIGA/DESLIGA PERMISSÕES DO MEMBRO
create or replace function public.update_member_permissions(
    p_household_id uuid,
    p_target_user_id uuid,
    p_can_create_transactions boolean,
    p_can_edit_transactions boolean,
    p_can_manage_categories boolean,
    p_can_manage_balance boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or not public.is_household_admin(p_household_id) then
        raise exception 'Apenas o administrador pode alterar permissões';
    end if;

    update public.household_members
    set can_create_transactions = p_can_create_transactions,
        can_edit_transactions = p_can_edit_transactions,
        can_manage_categories = p_can_manage_categories,
        can_manage_balance = p_can_manage_balance
    where household_id = p_household_id
      and user_id = p_target_user_id
      and role = 'member';

    if not found then
        raise exception 'Participante não encontrado ou é administrador';
    end if;
end;
$$;

-- 5. RPC: GARANTE CONTA ÚNICA + CATEGORIAS PADRÃO AUTOMATICAMENTE
create or replace function public.ensure_household_setup(
    p_household_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid;
    v_account_id uuid;
begin
    v_user_id := auth.uid();

    if v_user_id is null or not public.is_household_member(p_household_id) then
        raise exception 'Permissão negada';
    end if;

    perform 1
    from public.households h
    where h.id = p_household_id
    for update;

    select a.id
    into v_account_id
    from public.accounts a
    where a.household_id = p_household_id
      and a.is_archived = false
    order by a.created_at asc
    limit 1;

    if v_account_id is null then
        insert into public.accounts (
            household_id,
            name,
            type,
            initial_balance_cents,
            counts_towards_free_cash,
            created_by
        )
        values (
            p_household_id,
            'Conta Principal',
            'checking',
            0,
            true,
            v_user_id
        )
        returning id into v_account_id;
    end if;

    if not exists (
        select 1
        from public.categories c
        where c.household_id = p_household_id
    ) then
        perform public.seed_default_categories(p_household_id);
    end if;

    return v_account_id;
end;
$$;

-- 6. ATUALIZA create_transaction PARA RESPEITAR A PERMISSÃO 'create_transactions'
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

    if v_user_id is null or not public.has_household_permission(p_household_id, 'create_transactions') then
        raise exception 'Você não tem permissão para registrar lançamentos';
    end if;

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

-- 7. ATUALIZA POLÍTICAS RLS PARA RESPEITAR AS PERMISSÕES GRANULARES
drop policy if exists "accounts_household_all" on public.accounts;
drop policy if exists "categories_household_all" on public.categories;
drop policy if exists "transactions_household_all" on public.transactions;
drop policy if exists "splits_household_all" on public.transaction_splits;

-- Accounts: todos leem; só quem tem manage_balance (ou admin) altera
create policy "accounts_select_member"
on public.accounts for select to authenticated
using ((select public.is_household_member(household_id)));

create policy "accounts_write_permitted"
on public.accounts for all to authenticated
using ((select public.has_household_permission(household_id, 'manage_balance')))
with check ((select public.has_household_permission(household_id, 'manage_balance')));

-- Categories: todos leem; só quem tem manage_categories (ou admin) altera
create policy "categories_select_member"
on public.categories for select to authenticated
using ((select public.is_household_member(household_id)));

create policy "categories_write_permitted"
on public.categories for all to authenticated
using ((select public.has_household_permission(household_id, 'manage_categories')))
with check ((select public.has_household_permission(household_id, 'manage_categories')));

-- Transactions: todos leem; insert exige create_transactions; update/delete exige edit_transactions
create policy "transactions_select_member"
on public.transactions for select to authenticated
using ((select public.is_household_member(household_id)));

create policy "transactions_insert_permitted"
on public.transactions for insert to authenticated
with check ((select public.has_household_permission(household_id, 'create_transactions')));

create policy "transactions_update_permitted"
on public.transactions for update to authenticated
using ((select public.has_household_permission(household_id, 'edit_transactions')))
with check ((select public.has_household_permission(household_id, 'edit_transactions')));

create policy "transactions_delete_permitted"
on public.transactions for delete to authenticated
using ((select public.has_household_permission(household_id, 'edit_transactions')));

-- Splits: acompanha as permissões de transactions
create policy "splits_select_member"
on public.transaction_splits for select to authenticated
using ((select public.is_household_member(household_id)));

create policy "splits_insert_permitted"
on public.transaction_splits for insert to authenticated
with check ((select public.has_household_permission(household_id, 'create_transactions')));

create policy "splits_update_permitted"
on public.transaction_splits for update to authenticated
using ((select public.has_household_permission(household_id, 'edit_transactions')))
with check ((select public.has_household_permission(household_id, 'edit_transactions')));

create policy "splits_delete_permitted"
on public.transaction_splits for delete to authenticated
using ((select public.has_household_permission(household_id, 'edit_transactions')));

-- 8. PERMISSÕES DAS NOVAS FUNÇÕES
revoke all on function public.has_household_permission(uuid, text) from public, anon;
revoke all on function public.update_member_permissions(uuid, uuid, boolean, boolean, boolean, boolean) from public, anon;
revoke all on function public.ensure_household_setup(uuid) from public, anon;

grant execute on function public.has_household_permission(uuid, text) to authenticated;
grant execute on function public.update_member_permissions(uuid, uuid, boolean, boolean, boolean, boolean) to authenticated;
grant execute on function public.ensure_household_setup(uuid) to authenticated;