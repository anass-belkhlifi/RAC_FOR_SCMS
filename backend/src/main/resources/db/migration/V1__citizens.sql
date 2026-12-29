create table accounts (
  email varchar(254) primary key,
  name varchar(100) not null,
  password_hash text not null,
  role text not null default 'CITIZEN' check (role in ('CITIZEN','REVIEWER'))
);
create table complaints (
  id bigint generated always as identity primary key,
  owner varchar(254) not null references accounts(email),
  request_id uuid not null,
  subject varchar(140) not null,
  description varchar(20000) not null,
  city varchar(100) not null,
  created_at timestamptz not null default now(),
  status text not null default 'PENDING' check (status in ('PENDING','REVIEW','ROUTED')),
  attempts int not null default 0,
  retry_at timestamptz default now(),
  prediction jsonb,
  administration text,
  service text,
  complaint_type text,
  routed_at timestamptz,
  reviewer varchar(254) references accounts(email),
  review_note text,
  unique(owner, request_id)
);
create index by_citizen on complaints(owner, id desc);
create index queue on complaints(status, retry_at);
