
-- Create staging tables
create unlogged table if not exists stage_stops(
stop_id VARCHAR,stop_name VARCHAR,
stop_lat VARCHAR,stop_lon VARCHAR,
zone_id varchar(100));

create unlogged table if not exists stage_routes(
route_id VARCHAR,agency_id VARCHAR,
route_short_name VARCHAR,route_long_name VARCHAR,
route_type VARCHAR);

create unlogged table if not exists stage_trips(
route_id VARCHAR, service_id VARCHAR,
trip_id VARCHAR, trip_headsign VARCHAR,
shape_id VARCHAR);

create unlogged table if not exists stage_stop_times(
trip_id VARCHAR, arrival_time VARCHAR,
departure_time VARCHAR, stop_id VARCHAR,
stop_sequence VARCHAR);

create unlogged table if not exists stage_fares(
fare_id VARCHAR, price VARCHAR,
currency_type VARCHAR, payment_method VARCHAR,
transfers VARCHAR, transfer_duration VARCHAR,
agency_id VARCHAR);

create unlogged table if not exists stage_fare_rules(
fare_id VARCHAR, route_id VARCHAR,
origin_id VARCHAR, destination_id VARCHAR);

create unlogged table if not exists stage_shapes(
shape_id VARCHAR, shape_pt_lat VARCHAR,
shape_pt_lon VARCHAR, shape_pt_sequence VARCHAR,
shape_dist_traveled VARCHAR);

create unlogged table if not exists stage_calendar(
service_id VARCHAR, monday VARCHAR,
tuesday VARCHAR, wednesday VARCHAR,
thursday VARCHAR, friday VARCHAR,
saturday VARCHAR, sunday VARCHAR,
start_date VARCHAR, end_date VARCHAR);

CREATE UNLOGGED TABLE IF NOT EXISTS stage_calendar_dates(
service_id VARCHAR, date VARCHAR,
exception_type VARCHAR
);

create or replace function process_gtfs_records(agency_prefix VARCHAR, refresh_schedule BOOLEAN)
returns void as $$
begin
    perform pg_advisory_xact_lock(16421, 16);
    if exists (
        select 1 from pending_import pi
        where pi.id = 1 and pi.agency_id is distinct from agency_prefix
    ) then
        raise exception 'Staged schedule belongs to another agency';
    end if;

    insert into stops(stop_id, stop_name, stop_lat, stop_lon, zone_id)
    select agency_prefix ||'_'|| stop_id, stop_name, CAST(stop_lat AS NUMERIC), CAST(stop_lon AS NUMERIC), agency_prefix ||'_'|| nullif(zone_id,'')
    from stage_stops
    on conflict(stop_id) do update set
        stop_name = excluded.stop_name, stop_lat = excluded.stop_lat,
        stop_lon = excluded.stop_lon, zone_id = excluded.zone_id
    where refresh_schedule;

    -- Fix #134: Use the existing agency prefix as the agency ID
    insert into routes(route_id, agency_id, route_short_name, route_long_name, route_type)
    select agency_prefix ||'_'|| route_id, agency_prefix, route_short_name, route_long_name, CAST(route_type as integer)
    from stage_routes
    on conflict(route_id) do update set
        route_short_name = excluded.route_short_name, route_long_name = excluded.route_long_name,
        route_type = excluded.route_type
    where refresh_schedule and routes.agency_id = agency_prefix;

    insert into trips(trip_id, route_id, service_id, trip_headsign, shape_id)
    select agency_prefix ||'_'|| trip_id,agency_prefix ||'_'|| route_id, agency_prefix ||'_'|| service_id, trip_headsign,agency_prefix ||'_'|| nullif(shape_id,'')
    from stage_trips
    on conflict(trip_id) do update set
        route_id = excluded.route_id, service_id = excluded.service_id,
        trip_headsign = excluded.trip_headsign, shape_id = excluded.shape_id
    where refresh_schedule;

    if refresh_schedule then
        -- Replace details only for trips and shapes that are present in this upload.
        delete from stop_times live using stage_trips st
        where live.trip_id = agency_prefix || '_' || st.trip_id
          and not exists (
              select 1 from stage_stop_times incoming
              where incoming.trip_id = st.trip_id and incoming.stop_sequence::integer = live.stop_sequence
          );

        delete from shapes live using (select distinct shape_id from stage_shapes) staged
        where live.shape_id = agency_prefix || '_' || staged.shape_id
          and not exists (
              select 1 from stage_shapes incoming
              where incoming.shape_id = staged.shape_id
                and incoming.shape_pt_sequence::integer = live.shape_pt_sequence
          );
    end if;

    insert into stop_times(trip_id, arrival_time, departure_time, stop_id, stop_sequence)
    select agency_prefix ||'_'||trip_id, arrival_time, departure_time, agency_prefix ||'_'|| stop_id, CAST(stop_sequence as integer)
    from stage_stop_times
    on conflict(trip_id, stop_sequence) do update set
        arrival_time = excluded.arrival_time, departure_time = excluded.departure_time, stop_id = excluded.stop_id
    where refresh_schedule;

    insert into shapes(shape_id, shape_pt_lat, shape_pt_lon, shape_pt_sequence, shape_dist_traveled)
    select agency_prefix ||'_'|| shape_id, CAST(shape_pt_lat as numeric), CAST(shape_pt_lon as numeric), CAST(shape_pt_sequence as integer), CAST(nullif(shape_dist_traveled,'') as numeric)
    from stage_shapes
    on conflict(shape_id, shape_pt_sequence) do update set
        shape_pt_lat = excluded.shape_pt_lat, shape_pt_lon = excluded.shape_pt_lon,
        shape_dist_traveled = excluded.shape_dist_traveled
    where refresh_schedule;

    if refresh_schedule then
        -- A service may switch to explicit dates. Keep other services intact.
        delete from calendar live using (select distinct service_id from stage_trips) staged
        where live.service_id = agency_prefix || '_' || staged.service_id
          and not exists (select 1 from stage_calendar incoming where incoming.service_id = staged.service_id);

        delete from calendar_dates live using (select distinct service_id from stage_trips) staged
        where live.service_id = agency_prefix || '_' || staged.service_id
          and not exists (
              select 1 from stage_calendar_dates incoming
              where incoming.service_id = staged.service_id and to_date(incoming.date, 'YYYYMMDD') = live.date
          );
    end if;

    insert into calendar(service_id, monday, tuesday, wednesday, thursday, friday, saturday, sunday, start_date, end_date)
    select agency_prefix ||'_'|| service_id, CAST(monday as integer), CAST(tuesday as integer), CAST(wednesday as integer), CAST(thursday as integer), CAST(friday as integer), CAST(saturday as integer), CAST(sunday as integer), to_date(start_date, 'YYYYMMDD'), to_date(end_date, 'YYYYMMDD')
    from stage_calendar
    on conflict(service_id) do update set
        monday = excluded.monday, tuesday = excluded.tuesday, wednesday = excluded.wednesday,
        thursday = excluded.thursday, friday = excluded.friday, saturday = excluded.saturday,
        sunday = excluded.sunday, start_date = excluded.start_date, end_date = excluded.end_date
    where refresh_schedule;

    insert into calendar_dates(service_id, date, exception_type)
    select agency_prefix ||'_'|| service_id, to_date(date, 'YYYYMMDD'), CAST(exception_type as integer)
    from stage_calendar_dates
    on conflict(service_id, date) do update set exception_type = excluded.exception_type
    where refresh_schedule;

    -- Leave fare staging to the caller. Only publish_changes can apply staged fares to the live tables.
    truncate stage_stops, stage_routes, stage_trips, stage_stop_times, stage_shapes, stage_calendar, stage_calendar_dates;

    raise notice 'GTFS records have been successfully processed for: %', agency_prefix;
end;
$$ language plpgsql;

-- Preserve the existing fare-publish caller and its insert-only schedule behavior.
create or replace function process_gtfs_records(agency_prefix VARCHAR)
returns void as $$
    select process_gtfs_records(agency_prefix, FALSE);
$$ language sql;

create or replace function has_staged_schedule()
returns boolean as $$
    select exists (select 1 from stage_stops)
       and exists (select 1 from stage_routes)
       and exists (select 1 from stage_trips)
       and exists (select 1 from stage_stop_times)
       and (exists (select 1 from stage_calendar) or exists (select 1 from stage_calendar_dates));
$$ language sql stable;

-- Publish only the exact schedule that the admin reviewed.
create or replace function publish_schedule(expected_import_id UUID)
returns varchar as $$
declare
    pending_id uuid;
    pending_agency_id varchar;
    complete_fares boolean;
begin
    perform pg_advisory_xact_lock(16421, 16);
    select import_id, agency_id, fare_snapshot_complete
    into pending_id, pending_agency_id, complete_fares
    from pending_import where id = 1;

    if not found then
        raise exception 'No pending GTFS import found' using errcode = 'P0002';
    end if;
    if pending_id is distinct from expected_import_id then
        raise exception 'Pending GTFS import has changed' using errcode = 'FF001';
    end if;
    if complete_fares or not has_staged_schedule() then
        raise exception 'No schedule-only import is ready to publish' using errcode = 'FF002';
    end if;

    -- Match the review query's lock order before consuming schedule staging.
    lock table stage_fares in access exclusive mode;
    perform process_gtfs_records(pending_agency_id, TRUE);

    -- Any residual fare staging is unverified and belongs to this consumed import.
    truncate stage_fares, stage_fare_rules;
    delete from fare_change_statuses where agency_id = pending_agency_id;
    delete from pending_import where id = 1 and import_id = expected_import_id;
    update agencies set last_published_at = NOW() where agency_id = pending_agency_id;
    return pending_agency_id;
end;
$$ language plpgsql;
