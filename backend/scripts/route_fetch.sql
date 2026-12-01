create or replace function find_routes(
    start_lat numeric, start_lon numeric, end_lat numeric, end_lon numeric,
    req_time varchar, req_date varchar
)
returns table(
    agency_1 varchar, route_1 varchar, depart_1 varchar, arrive_1 varchar,
    agency_2 varchar, route_2 varchar, depart_2 varchar, arrive_2 varchar,
    transfer_stop varchar, start_stop_name varchar, end_stop_name varchar
) as $$
begin
    return query
    with active_services as (
        select c.service_id from calendar c
        where c.start_date <= req_date::date and c.end_date >= req_date::date
        and(
            (extract(isodow from req_date::date) = 1 and c.monday = 1) or
            (extract(isodow from req_date::date) = 2 and c.tuesday = 1) or 
            (extract(isodow from req_date::date) = 3 and c.wednesday = 1) or 
            (extract(isodow from req_date::date) = 4 and c.thursday = 1) or 
            (extract(isodow from req_date::date) = 5 and c.friday = 1) or 
            (extract(isodow from req_date::date) = 6 and c.saturday = 1) or 
            (extract(isodow from req_date::date) = 7 and c.sunday = 1) 
        )
        except
        select cd.service_id from calendar_dates cd where cd.date = req_date::date and cd.exception_type = 2
        union
        select cd.service_id from calendar_dates cd where cd.date = req_date::date and cd.exception_type = 1
    ),
    nearest_starts as(
        select stop_id, stop_name from stops
        order by (stop_lat-start_lat)^2 + (stop_lon - start_lon)^2 limit 5
    ),
    nearest_ends as(
        select stop_id, stop_name from stops
        order by (stop_lat - end_lat)^2 + (stop_lon - end_lon)^2 limit 5
    )
    select r.agency_id::varchar as agency_1, r.route_short_name::varchar, st1.departure_time::varchar, st2.arrival_time::varchar, null::varchar as agency_2, null::varchar as route_2, null::varchar as depart_2, null::varchar as arrive_2, null::varchar as transfer_stop, ss.stop_name::varchar, es.stop_name::varchar
    from stop_times st1 join stop_times st2 on st1.trip_id = st2.trip_id join trips t on t.trip_id = st1.trip_id join routes r on r.route_id = t.route_id
    join nearest_starts ss on st1.stop_id = ss.stop_id
    join nearest_ends es on st2.stop_id = es.stop_id
    where st1.stop_sequence < st2.stop_sequence
    and st1.departure_time::interval >= req_time::interval
    and st1.departure_time::interval <= (req_time::interval + interval '60 minutes')
    and t.service_id in (select service_id from active_services)
    order by st1.departure_time asc limit 3;
        return query
    with active_services as (
        select c.service_id from calendar c
        where c.start_date <= req_date::date and c.end_date >= req_date::date
        and(
            (extract(isodow from req_date::date) = 1 and c.monday = 1) or
            (extract(isodow from req_date::date) = 2 and c.tuesday = 1) or
            (extract(isodow from req_date::date) = 3 and c.wednesday = 1) or
            (extract(isodow from req_date::date) = 4 and c.thursday = 1) or
            (extract(isodow from req_date::date) = 5 and c.friday = 1) or
            (extract(isodow from req_date::date) = 6 and c.saturday = 1) or
            (extract(isodow from req_date::date) = 7 and c.sunday = 1)
        )
        except
        select cd.service_id from calendar_dates cd where cd.date = req_date::date and cd.exception_type = 2
        union
        select cd.service_id from calendar_dates cd where cd.date = req_date::date and cd.exception_type = 1
    ),
    nearest_starts as(
        select stop_id, stop_name from stops
        order by (stop_lat-start_lat)^2 + (stop_lon - start_lon)^2 limit 5
    ),
    nearest_ends as(
        select stop_id, stop_name from stops
        order by (stop_lat - end_lat)^2 + (stop_lon - end_lon)^2 limit 5
    )
    select r1.agency_id::varchar as agency_1, r1.route_short_name::varchar, st_a1.departure_time::varchar, st_a2.arrival_time::varchar, r2.agency_id::varchar as agency_2, r2.route_short_name::varchar, st_b1.departure_time::varchar, st_b2.arrival_time::varchar, s_transfer.stop_name::varchar as transfer_stop, ss.stop_name::varchar, es.stop_name::varchar
    from stop_times st_a1 
    join stop_times st_a2 on st_a1.trip_id = st_a2.trip_id and st_a1.stop_sequence < st_a2.stop_sequence
    join trips t1 on t1.trip_id = st_a1.trip_id 
    join routes r1 on r1.route_id = t1.route_id 
    join stops s_a on s_a.stop_id = st_a2.stop_id
    join stops s_b on (s_a.stop_lat - s_b.stop_lat)^2 + (s_a.stop_lon - s_b.stop_lon)^2 < 0.0001
    join stop_times st_b1 on st_b1.stop_id = s_b.stop_id 
    join stop_times st_b2 on st_b1.trip_id = st_b2.trip_id and st_b1.stop_sequence < st_b2.stop_sequence 
    join trips t2 on t2.trip_id = st_b1.trip_id 
    join routes r2 on r2.route_id = t2.route_id 
    
    join stops s_transfer on s_transfer.stop_id = st_a2.stop_id
    join nearest_starts ss on st_a1.stop_id = ss.stop_id
    join nearest_ends es on st_b2.stop_id = es.stop_id
    where st_a1.departure_time::interval >= req_time::interval 
    and st_a1.departure_time::interval <= (req_time::interval + interval '60 minutes')
    and st_b1.departure_time::interval >= st_a2.arrival_time::interval 
    and st_b1.departure_time::interval <= (st_a2.arrival_time::interval + interval '60 minutes')
    and (r1.agency_id, r1.route_id) <> (r2.agency_id, r2.route_id)
    and t1.service_id in (select service_id from active_services)
    and t2.service_id in (select service_id from active_services)
    order by st_a1.departure_time asc 
    limit 3;
end;
$$ language plpgsql;