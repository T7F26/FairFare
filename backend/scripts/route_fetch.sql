-- The return type now includes the IDs and stop sequences used to draw each ride.
drop function if exists find_routes(numeric, numeric, numeric, numeric, varchar, varchar);
drop function if exists find_routes(numeric, numeric, numeric, numeric, varchar, varchar, boolean);

create or replace function find_routes(
    start_lat numeric, start_lon numeric, end_lat numeric, end_lon numeric,
    req_time varchar, req_date varchar,
    -- Routes with two transfers take most of the search time. Fare tests turn them off
    -- (a route with three rides is almost never the cheapest), so Run all finishes within 30 seconds.
    include_two_transfers boolean default true
)
returns table(
    agency_1 varchar, route_1 varchar,route_type_1 integer, depart_1 varchar, arrive_1 varchar, 
    agency_2 varchar, route_2 varchar,route_type_2 integer, depart_2 varchar, arrive_2 varchar, 
    transfer_stop varchar, start_stop_name varchar, end_stop_name varchar, 
    agency_mid varchar, route_mid varchar,route_type_mid integer, depart_mid varchar, arrive_mid varchar, 
    -- Each transfer stop on its own, so Route Details can show each one between its rides.
    transfer_stop_1 varchar, transfer_stop_2 varchar,
    trip_1 varchar, trip_mid varchar, trip_2 varchar,
    -- Transfer IDs identify the alighting end of each transfer.
    start_stop_id varchar, transfer_stop_1_id varchar, transfer_stop_2_id varchar, end_stop_id varchar,
    -- A transfer can have separate alighting and boarding stops. Sequences distinguish repeat visits.
    board_stop_1_id varchar, alight_stop_1_id varchar,
    board_stop_1_sequence integer, alight_stop_1_sequence integer,
    board_stop_mid_id varchar, alight_stop_mid_id varchar,
    board_stop_mid_sequence integer, alight_stop_mid_sequence integer,
    board_stop_2_id varchar, alight_stop_2_id varchar,
    board_stop_2_sequence integer, alight_stop_2_sequence integer
) as $$
#variable_conflict use_column
declare
    v_date date := req_date::date;
    v_dow int := extract(isodow from req_date::date)::int;
    v_start_sec int := (
        split_part(req_time, ':', 1)::int * 3600 +
        split_part(req_time, ':', 2)::int * 60 +
        coalesce(nullif(split_part(req_time, ':', 3), '')::int, 0)
    );
    v_end_sec int := v_start_sec + 3600;
begin
    return query
    with active_services as (
        select distinct service_id
        from (
            select c.service_id
            from calendar c
            where c.start_date <= v_date
              and c.end_date >= v_date
              and (
                  (v_dow = 1 and c.monday = 1) or
                  (v_dow = 2 and c.tuesday = 1) or
                  (v_dow = 3 and c.wednesday = 1) or
                  (v_dow = 4 and c.thursday = 1) or
                  (v_dow = 5 and c.friday = 1) or
                  (v_dow = 6 and c.saturday = 1) or
                  (v_dow = 7 and c.sunday = 1)
              )
            except
            select cd.service_id
            from calendar_dates cd
            where cd.date = v_date
              and cd.exception_type = 2
            union
            select cd.service_id
            from calendar_dates cd
            where cd.date = v_date
              and cd.exception_type = 1
        ) svc
    ),
    start_box as (
        select stop_id, stop_name
        from stops
        where stop_lat between start_lat - 0.05 and start_lat + 0.05
          and stop_lon between start_lon - 0.05 and start_lon + 0.05
        order by (stop_lat - start_lat)^2 + (stop_lon - start_lon)^2
        limit 5
    ),
    nearest_starts as (
        select stop_id, stop_name from start_box
        union all
        select stop_id, stop_name
        from (
            select s.stop_id, s.stop_name
            from stops s
            where not exists (select 1 from start_box)
            order by (s.stop_lat - start_lat)^2 + (s.stop_lon - start_lon)^2
            limit 5
        ) fallback_starts
    ),
    end_box as (
        select stop_id, stop_name
        from stops
        where stop_lat between end_lat - 0.05 and end_lat + 0.05
          and stop_lon between end_lon - 0.05 and end_lon + 0.05
        order by (stop_lat - end_lat)^2 + (stop_lon - end_lon)^2
        limit 5
    ),
    nearest_ends as (
        select stop_id, stop_name from end_box
        union all
        select stop_id, stop_name
        from (
            select s.stop_id, s.stop_name
            from stops s
            where not exists (select 1 from end_box)
            order by (s.stop_lat - end_lat)^2 + (s.stop_lon - end_lon)^2
            limit 5
        ) fallback_ends
    ),
    direct_routes as (
        select
            r.agency_id::varchar as agency_1,
            r.route_short_name::varchar as route_1,
            r.route_type::integer as route_type_1,
            st1.departure_time::varchar as depart_1,
            st2.arrival_time::varchar as arrive_1,
            null::varchar as agency_2,
            null::varchar as route_2,
            null::integer as route_type_2,
            null::varchar as depart_2,
            null::varchar as arrive_2,
            null::varchar as transfer_stop,
            ss.stop_name::varchar as start_stop_name,
            es.stop_name::varchar as end_stop_name,
            null::varchar as agency_mid,
            null::varchar as route_mid,
            null::integer as route_type_mid,
            null::varchar as depart_mid,
            null::varchar as arrive_mid,
            null::varchar as transfer_stop_1,
            null::varchar as transfer_stop_2,
            t.trip_id::varchar as trip_1,
            null::varchar as trip_mid,
            null::varchar as trip_2,
            st1.stop_id::varchar as board_stop_1_id,
            st2.stop_id::varchar as alight_stop_1_id,
            st1.stop_sequence as board_stop_1_sequence,
            st2.stop_sequence as alight_stop_1_sequence,
            null::varchar as board_stop_mid_id,
            null::varchar as alight_stop_mid_id,
            null::integer as board_stop_mid_sequence,
            null::integer as alight_stop_mid_sequence,
            null::varchar as board_stop_2_id,
            null::varchar as alight_stop_2_id,
            null::integer as board_stop_2_sequence,
            null::integer as alight_stop_2_sequence,
            (
                split_part(st1.departure_time, ':', 1)::int * 3600 +
                split_part(st1.departure_time, ':', 2)::int * 60 +
                coalesce(nullif(split_part(st1.departure_time, ':', 3), '')::int, 0)
            ) as dep_sec
        from nearest_starts ss
        join stop_times st1 on st1.stop_id = ss.stop_id
        join trips t on t.trip_id = st1.trip_id
        join active_services asvc on asvc.service_id = t.service_id
        join routes r on r.route_id = t.route_id
        join stop_times st2 on st2.trip_id = st1.trip_id
        join nearest_ends es on es.stop_id = st2.stop_id
        where st1.stop_sequence < st2.stop_sequence
          and (
              split_part(st1.departure_time, ':', 1)::int * 3600 +
              split_part(st1.departure_time, ':', 2)::int * 60 +
              coalesce(nullif(split_part(st1.departure_time, ':', 3), '')::int, 0)
          ) between v_start_sec and v_end_sec
        order by dep_sec asc
        limit 3
    ),
    leg1_candidates as (
        select
            t1.trip_id as trip_1,
            t1.route_id as route_1_id,
            r1.agency_id as agency_1,
            r1.route_short_name as route_1,
            r1.route_type as route_type_1,
            ss.stop_name as start_stop_name,
            st_a1.departure_time as depart_1,
            st_a2.arrival_time as arrive_1,
            st_a2.stop_id as transfer_stop_id,
            st_a1.stop_id as board_stop_1_id,
            st_a1.stop_sequence as board_stop_1_sequence,
            st_a2.stop_sequence as alight_stop_1_sequence,
            s_a.stop_name as transfer_stop_name,
            s_a.stop_lat as s_a_lat,
            s_a.stop_lon as s_a_lon,
            (
                split_part(st_a1.departure_time, ':', 1)::int * 3600 +
                split_part(st_a1.departure_time, ':', 2)::int * 60 +
                coalesce(nullif(split_part(st_a1.departure_time, ':', 3), '')::int, 0)
            ) as dep1_sec,
            (
                split_part(st_a2.arrival_time, ':', 1)::int * 3600 +
                split_part(st_a2.arrival_time, ':', 2)::int * 60 +
                coalesce(nullif(split_part(st_a2.arrival_time, ':', 3), '')::int, 0)
            ) as arr1_sec
        from nearest_starts ss
        join stop_times st_a1 on st_a1.stop_id = ss.stop_id
        join trips t1 on t1.trip_id = st_a1.trip_id
        join active_services asvc on asvc.service_id = t1.service_id
        join routes r1 on r1.route_id = t1.route_id
        join stop_times st_a2 on st_a2.trip_id = st_a1.trip_id
        join stops s_a on s_a.stop_id = st_a2.stop_id
        where st_a1.stop_sequence < st_a2.stop_sequence
          and (
              split_part(st_a1.departure_time, ':', 1)::int * 3600 +
              split_part(st_a1.departure_time, ':', 2)::int * 60 +
              coalesce(nullif(split_part(st_a1.departure_time, ':', 3), '')::int, 0)
          ) between v_start_sec and v_end_sec
    ),
    transfer_routes as (
        select
            l1.agency_1::varchar as agency_1,
            l1.route_1::varchar as route_1,
            l1.route_type_1::integer as route_type_1,
            l1.depart_1::varchar as depart_1,
            l1.arrive_1::varchar as arrive_1,
            r2.agency_id::varchar as agency_2,
            r2.route_short_name::varchar as route_2,
            r2.route_type::integer as route_type_2,
            st_b1.departure_time::varchar as depart_2,
            st_b2.arrival_time::varchar as arrive_2,
            l1.transfer_stop_name::varchar as transfer_stop,
            l1.start_stop_name::varchar as start_stop_name,
            es.stop_name::varchar as end_stop_name,
            null::varchar as agency_mid,
            null::varchar as route_mid,
            null::integer as route_type_mid,
            null::varchar as depart_mid,
            null::varchar as arrive_mid,
            l1.transfer_stop_name::varchar as transfer_stop_1,
            null::varchar as transfer_stop_2,
            l1.trip_1::varchar as trip_1,
            null::varchar as trip_mid,
            t2.trip_id::varchar as trip_2,
            l1.board_stop_1_id::varchar as board_stop_1_id,
            l1.transfer_stop_id::varchar as alight_stop_1_id,
            l1.board_stop_1_sequence,
            l1.alight_stop_1_sequence,
            null::varchar as board_stop_mid_id,
            null::varchar as alight_stop_mid_id,
            null::integer as board_stop_mid_sequence,
            null::integer as alight_stop_mid_sequence,
            st_b1.stop_id::varchar as board_stop_2_id,
            st_b2.stop_id::varchar as alight_stop_2_id,
            st_b1.stop_sequence as board_stop_2_sequence,
            st_b2.stop_sequence as alight_stop_2_sequence,
            l1.dep1_sec as dep_sec
        from leg1_candidates l1
        join stops s_b
          on s_b.stop_lat between l1.s_a_lat - 0.01 and l1.s_a_lat + 0.01
         and s_b.stop_lon between l1.s_a_lon - 0.01 and l1.s_a_lon + 0.01
         and (l1.s_a_lat - s_b.stop_lat)^2 + (l1.s_a_lon - s_b.stop_lon)^2 < 0.0001
        join stop_times st_b1 on st_b1.stop_id = s_b.stop_id
        join trips t2 on t2.trip_id = st_b1.trip_id
        join active_services asvc2 on asvc2.service_id = t2.service_id
        join routes r2 on r2.route_id = t2.route_id
        join stop_times st_b2 on st_b2.trip_id = st_b1.trip_id
        join nearest_ends es on es.stop_id = st_b2.stop_id
        where st_b1.stop_sequence < st_b2.stop_sequence
          and (l1.agency_1, l1.route_1_id) is distinct from (r2.agency_id, t2.route_id)
          and (
              split_part(st_b1.departure_time, ':', 1)::int * 3600 +
              split_part(st_b1.departure_time, ':', 2)::int * 60 +
              coalesce(nullif(split_part(st_b1.departure_time, ':', 3), '')::int, 0)
          ) between l1.arr1_sec and (l1.arr1_sec + 3600)
        order by l1.dep1_sec asc
        limit 3
    ),
    leg2_candidates as (
        select
            l1.agency_1,
            l1.route_1,
            l1.route_type_1,
            l1.route_1_id,
            l1.depart_1,
            l1.arrive_1,
            l1.transfer_stop_name as transfer_1_name,
            l1.trip_1,
            l1.board_stop_1_id,
            l1.transfer_stop_id,
            l1.board_stop_1_sequence,
            l1.alight_stop_1_sequence,
            l1.start_stop_name,
            l1.dep1_sec,
            r2.agency_id as agency_2,
            r2.route_short_name as route_2,
            r2.route_type as route_type_2,
            t2.route_id as route_2_id,
            st_b1.departure_time as depart_2,
            st_b2.arrival_time as arrive_2,
            st_b2.stop_id as transfer_2_stop_id,
            t2.trip_id as trip_mid,
            st_b1.stop_id as board_stop_mid_id,
            st_b1.stop_sequence as board_stop_mid_sequence,
            st_b2.stop_sequence as alight_stop_mid_sequence,
            s_b2.stop_name as transfer_2_name,
            s_b2.stop_lat as s_b2_lat,
            s_b2.stop_lon as s_b2_lon,
            (
                split_part(st_b2.arrival_time, ':', 1)::int * 3600 +
                split_part(st_b2.arrival_time, ':', 2)::int * 60 +
                coalesce(nullif(split_part(st_b2.arrival_time, ':', 3), '')::int, 0)
            ) as arr2_sec
        from (
            select *
            from leg1_candidates
            where include_two_transfers
            order by dep1_sec asc
            limit 40
        ) l1
        join stops s_b1
          on s_b1.stop_lat between l1.s_a_lat - 0.01 and l1.s_a_lat + 0.01
         and s_b1.stop_lon between l1.s_a_lon - 0.01 and l1.s_a_lon + 0.01
         and (l1.s_a_lat - s_b1.stop_lat)^2 + (l1.s_a_lon - s_b1.stop_lon)^2 < 0.0001
        join stop_times st_b1 on st_b1.stop_id = s_b1.stop_id
        join trips t2 on t2.trip_id = st_b1.trip_id
        join active_services asvc2 on asvc2.service_id = t2.service_id
        join routes r2 on r2.route_id = t2.route_id
        join stop_times st_b2 on st_b2.trip_id = st_b1.trip_id
        join stops s_b2 on s_b2.stop_id = st_b2.stop_id
        where st_b1.stop_sequence < st_b2.stop_sequence
          and (l1.agency_1, l1.route_1_id) is distinct from (r2.agency_id, t2.route_id)
          and (
              split_part(st_b1.departure_time, ':', 1)::int * 3600 +
              split_part(st_b1.departure_time, ':', 2)::int * 60 +
              coalesce(nullif(split_part(st_b1.departure_time, ':', 3), '')::int, 0)
          ) between l1.arr1_sec and (l1.arr1_sec + 3600)
    ),
    two_transfer_routes as (
        select
            l2.agency_1::varchar as agency_1,
            l2.route_1::varchar as route_1,
            l2.route_type_1::integer as route_type_1,
            l2.depart_1::varchar as depart_1,
            l2.arrive_1::varchar as arrive_1,
            r3.agency_id::varchar as agency_2,
            r3.route_short_name::varchar as route_2,
            r3.route_type::integer as route_type_2,
            st_c1.departure_time::varchar as depart_2,
            st_c2.arrival_time::varchar as arrive_2,
            (l2.transfer_1_name || ' -> ' || l2.transfer_2_name)::varchar as transfer_stop,
            l2.start_stop_name::varchar as start_stop_name,
            es.stop_name::varchar as end_stop_name,
            l2.agency_2::varchar as agency_mid,
            l2.route_2::varchar as route_mid,
            l2.route_type_2::integer as route_type_mid,
            l2.depart_2::varchar as depart_mid,
            l2.arrive_2::varchar as arrive_mid,
            l2.transfer_1_name::varchar as transfer_stop_1,
            l2.transfer_2_name::varchar as transfer_stop_2,
            l2.trip_1::varchar as trip_1,
            l2.trip_mid::varchar as trip_mid,
            t3.trip_id::varchar as trip_2,
            l2.board_stop_1_id::varchar as board_stop_1_id,
            l2.transfer_stop_id::varchar as alight_stop_1_id,
            l2.board_stop_1_sequence,
            l2.alight_stop_1_sequence,
            l2.board_stop_mid_id::varchar as board_stop_mid_id,
            l2.transfer_2_stop_id::varchar as alight_stop_mid_id,
            l2.board_stop_mid_sequence,
            l2.alight_stop_mid_sequence,
            st_c1.stop_id::varchar as board_stop_2_id,
            st_c2.stop_id::varchar as alight_stop_2_id,
            st_c1.stop_sequence as board_stop_2_sequence,
            st_c2.stop_sequence as alight_stop_2_sequence,
            l2.dep1_sec as dep_sec
        from leg2_candidates l2
        join stops s_c1
          on s_c1.stop_lat between l2.s_b2_lat - 0.01 and l2.s_b2_lat + 0.01
         and s_c1.stop_lon between l2.s_b2_lon - 0.01 and l2.s_b2_lon + 0.01
         and (l2.s_b2_lat - s_c1.stop_lat)^2 + (l2.s_b2_lon - s_c1.stop_lon)^2 < 0.0001
        join stop_times st_c1 on st_c1.stop_id = s_c1.stop_id
        join trips t3 on t3.trip_id = st_c1.trip_id
        join active_services asvc3 on asvc3.service_id = t3.service_id
        join routes r3 on r3.route_id = t3.route_id
        join stop_times st_c2 on st_c2.trip_id = st_c1.trip_id
        join nearest_ends es on es.stop_id = st_c2.stop_id
        where st_c1.stop_sequence < st_c2.stop_sequence
          and (l2.agency_2, l2.route_2_id) is distinct from (r3.agency_id, t3.route_id)
          and (
              split_part(st_c1.departure_time, ':', 1)::int * 3600 +
              split_part(st_c1.departure_time, ':', 2)::int * 60 +
              coalesce(nullif(split_part(st_c1.departure_time, ':', 3), '')::int, 0)
          ) between l2.arr2_sec and (l2.arr2_sec + 3600)
        order by l2.dep1_sec asc
        limit 3
    )
    select
        agency_1, route_1, route_type_1, depart_1, arrive_1,
        agency_2, route_2, route_type_2, depart_2, arrive_2,
        transfer_stop, start_stop_name, end_stop_name,
        agency_mid, route_mid, route_type_mid, depart_mid, arrive_mid,
        transfer_stop_1, transfer_stop_2,
        trip_1, trip_mid, trip_2,
        board_stop_1_id, null::varchar, null::varchar, alight_stop_1_id,
        board_stop_1_id, alight_stop_1_id, board_stop_1_sequence, alight_stop_1_sequence,
        board_stop_mid_id, alight_stop_mid_id, board_stop_mid_sequence, alight_stop_mid_sequence,
        board_stop_2_id, alight_stop_2_id, board_stop_2_sequence, alight_stop_2_sequence
    from direct_routes
    union all
    select
        agency_1, route_1, route_type_1, depart_1, arrive_1,
        agency_2, route_2, route_type_2, depart_2, arrive_2,
        transfer_stop, start_stop_name, end_stop_name,
        agency_mid, route_mid, route_type_mid, depart_mid, arrive_mid,
        transfer_stop_1, transfer_stop_2,
        trip_1, trip_mid, trip_2,
        board_stop_1_id, alight_stop_1_id, null::varchar, alight_stop_2_id,
        board_stop_1_id, alight_stop_1_id, board_stop_1_sequence, alight_stop_1_sequence,
        board_stop_mid_id, alight_stop_mid_id, board_stop_mid_sequence, alight_stop_mid_sequence,
        board_stop_2_id, alight_stop_2_id, board_stop_2_sequence, alight_stop_2_sequence
    from transfer_routes
    union all
    select
        agency_1, route_1, route_type_1, depart_1, arrive_1,
        agency_2, route_2, route_type_2, depart_2, arrive_2,
        transfer_stop, start_stop_name, end_stop_name,
        agency_mid, route_mid, route_type_mid, depart_mid, arrive_mid,
        transfer_stop_1, transfer_stop_2,
        trip_1, trip_mid, trip_2,
        board_stop_1_id, alight_stop_1_id, alight_stop_mid_id, alight_stop_2_id,
        board_stop_1_id, alight_stop_1_id, board_stop_1_sequence, alight_stop_1_sequence,
        board_stop_mid_id, alight_stop_mid_id, board_stop_mid_sequence, alight_stop_mid_sequence,
        board_stop_2_id, alight_stop_2_id, board_stop_2_sequence, alight_stop_2_sequence
    from two_transfer_routes;
end;
$$ language plpgsql;
