create table if not exists sessions(
    token varchar(255) primary key,
    user_id integer not null references users(user_id) on delete cascade,
    created_at timestamp with time zone default CURRENT_TIMESTAMP
);

alter table favorites drop column if exists origin_stop_id;
alter table favorites drop column if exists destination_stop_id;
alter table favorites drop column if exists name;
alter table favorites add column if not exists start_name varchar(255);
alter table favorites add column if not exists start_lat numeric(9,6);
alter table favorites add column if not exists start_lon numeric(9,6);
alter table favorites add column if not exists end_name varchar(255);
alter table favorites add column if not exists end_lat numeric(9,6);
alter table favorites add column if not exists end_lon numeric(9,6);