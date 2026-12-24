-- Lets the owner change the staff password from the panel. Until then ADMIN_PASSWORD_HASH applies.
-- Locked out? Delete this row and the password from ADMIN_PASSWORD_HASH works again.
create table staff_password (
  id int primary key default 1 check (id = 1),
  hash text not null,
  changed_at timestamptz not null default now()
);
alter table staff_password enable row level security;

-- Gateway payments are matched by our own payment id, so a repeated bank reference must not turn away real money.
-- For TrxIDs typed by customers the rule stays: one TrxID, one booking.
drop index payments_trx;
create unique index payments_trx on payments (method, trx_id)
  where trx_id is not null and status <> 'rejected' and method <> 'gateway';
