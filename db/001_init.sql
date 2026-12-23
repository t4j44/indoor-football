-- One row per occupied hour. The primary key is what makes a double booking impossible:
-- the database refuses a second row for the same hour, whatever the application does.
-- "day" is the arena day, which runs 06:00 -> 06:00. hour 6..23 is that date, 24..29 is after midnight.
create table settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table bookings (
  id bigint generated always as identity primary key,
  code text not null unique,
  token text not null unique,
  request_id text unique,
  kind text not null default 'booking' check (kind in ('booking','block')),
  source text not null default 'online' check (source in ('online','admin')),
  status text not null check (status in ('held','review','confirmed','cancelled','expired')),
  name text not null,
  phone text not null default '',
  day date not null,
  hours smallint[] not null check (cardinality(hours) > 0),
  subtotal int not null default 0 check (subtotal >= 0),
  discount int not null default 0 check (discount >= 0 and discount <= subtotal),
  total int not null default 0 check (total = subtotal - discount),
  pay_now int not null default 0 check (pay_now >= 0 and pay_now <= total),
  paid int not null default 0 check (paid >= 0),
  coupon text,
  note text not null default '',
  cancel_reason text,
  hold_expires_at timestamptz,
  hold_extended boolean not null default false,
  created_at timestamptz not null default now(),
  check (status <> 'held' or hold_expires_at is not null)
);
create index bookings_day on bookings (day);
create index bookings_phone on bookings (phone, status);
create index bookings_status on bookings (status, created_at);

create table slots (
  day date not null,
  hour smallint not null check (hour between 6 and 29),
  booking_id bigint not null references bookings(id) on delete cascade,
  primary key (day, hour)
);
create index slots_booking on slots (booking_id);

create table payments (
  id text primary key,
  booking_id bigint not null references bookings(id),
  method text not null check (method in ('bkash','nagad','gateway','cash')),
  trx_id text,
  amount int not null check (amount >= 0),
  status text not null check (status in ('initiated','submitted','verified','rejected','refund_due','refunded')),
  created_at timestamptz not null default now()
);
create index payments_booking on payments (booking_id);
-- The same bKash/Nagad transaction can never pay for two bookings.
create unique index payments_trx on payments (method, trx_id) where trx_id is not null and status <> 'rejected';

create table coupons (
  code text primary key,
  kind text not null check (kind in ('percent','flat')),
  value int not null check (value > 0 and (kind = 'flat' or value <= 100)),
  max_uses int check (max_uses > 0),
  expires_on date,
  active boolean not null default true
);

create table reviews (
  booking_id bigint primary key references bookings(id),
  name text not null,
  rating smallint not null check (rating between 1 and 5),
  body text not null,
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create table events (
  id bigint generated always as identity primary key,
  booking_id bigint not null references bookings(id) on delete cascade,
  actor text not null,
  action text not null,
  at timestamptz not null default now()
);
create index events_booking on events (booking_id);

create table attempts (
  key text not null,
  at timestamptz not null default now()
);
create index attempts_key on attempts (key, at);

-- On Supabase these tables would otherwise be reachable through its public API.
-- No policies = nobody but the server's own database connection can read them.
alter table settings enable row level security;
alter table bookings enable row level security;
alter table slots enable row level security;
alter table payments enable row level security;
alter table coupons enable row level security;
alter table reviews enable row level security;
alter table events enable row level security;
alter table attempts enable row level security;
