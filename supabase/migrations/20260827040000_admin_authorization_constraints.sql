begin;

alter table public.admin_memberships
  drop constraint admin_memberships_role_check;

alter table public.admin_memberships
  add constraint admin_memberships_role_check
  check (role in ('owner', 'manager', 'staff'));

alter table public.audit_logs
  add constraint audit_logs_tenant_id_store_id_fkey
  foreign key (tenant_id, store_id)
  references public.stores (tenant_id, id)
  on delete restrict;

commit;
