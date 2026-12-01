create index if not exists idx_stops_stop_name
on stops(stop_name);

create index if not exists idx_stops_zone_id
on stops(zone_id);

create index if not exists idx_trips_route_id
on trips(route_id);

create index if not exists idx_trips_service_id
on trips(service_id);

create index if not exists idx_stop_times_stop_id
on stop_times(stop_id);

create index if not exists idx_stop_times_stop_departure
on stop_times(stop_id, departure_time);