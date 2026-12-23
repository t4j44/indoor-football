-- Photos the owner uploads from the staff panel. Shrunk in the browser first, so rows stay small.
create table images (
  id text primary key,
  mime text not null check (mime in ('image/webp','image/jpeg')),
  width int not null check (width between 1 and 4000),
  height int not null check (height between 1 and 4000),
  large bytea not null,
  small bytea not null,
  position bigint generated always as identity
);
alter table images enable row level security;
