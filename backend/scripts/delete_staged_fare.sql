create or replace function delete_staged_fare(agency_prefix varchar,f_fare_id varchar)
returns void as $$
begin
    perform pg_advisory_xact_lock(16421, 16);
    delete from stage_fares sf using pending_import pi
    where pi.id = 1 and pi.agency_id = agency_prefix
      and agency_prefix || '_' || sf.fare_id = f_fare_id;

    -- A manually shortened snapshot can no longer prove a live fare was removed.
    if found then
        update pending_import set fare_snapshot_complete = false
        where id = 1 and agency_id = agency_prefix;
    end if;
end;
$$ language plpgsql;
