create or replace function publish_changes(f_agency_id VARCHAR)
returns integer as $$
declare
    approved_ids varchar[];
    removed_ids varchar[];
    total_changes integer;
    resolved_changes integer;
begin
    -- Serialize direct SQL calls with uploads and approval changes as well.
    perform pg_advisory_xact_lock(16421, 16);

    select count(*)::integer,
           count(*) filter (where coalesce(fcs.status, 'waiting') in ('approved', 'rejected'))::integer
    into total_changes, resolved_changes
    from compare_fares(f_agency_id) cf
    join pending_import pi on pi.id = 1 and pi.agency_id = f_agency_id
    left join fare_change_statuses fcs
      on fcs.agency_id = f_agency_id and fcs.fare_id = cf.fare_id and fcs.updated_at >= pi.uploaded_at;

    if total_changes = 0 or resolved_changes < total_changes then
        raise exception 'No approved changes to publish' using errcode = 'P0001';
    end if;

    select array_agg(cf.fare_id),
           array_agg(cf.fare_id) filter (where cf.changed_type = 'Fare removed')
    into approved_ids, removed_ids
    from compare_fares(f_agency_id) cf
    join fare_change_statuses fcs on fcs.agency_id = f_agency_id and fcs.fare_id = cf.fare_id
    join pending_import pi on pi.id = 1 and pi.agency_id = f_agency_id
    where fcs.status = 'approved' and fcs.updated_at >= pi.uploaded_at;

    if approved_ids is not null then
        delete from fares f
        where f.agency_id = f_agency_id and f.fare_id = any(removed_ids);

        -- Process routes first so approved fare rules can reference new routes.
        perform process_gtfs_records(f_agency_id);
        insert into fares(fare_id, price, currency_type, payment_method, transfers, transfer_duration, agency_id)
        select f_agency_id || '_' || sf.fare_id, sf.price::numeric, sf.currency_type,
               sf.payment_method::integer, nullif(sf.transfers, '')::integer,
               nullif(sf.transfer_duration, '')::integer, f_agency_id
        from stage_fares sf
        where (f_agency_id || '_' || sf.fare_id) = any(approved_ids)
        on conflict(fare_id) do update set
            price = excluded.price, currency_type = excluded.currency_type,
            payment_method = excluded.payment_method, transfers = excluded.transfers,
            transfer_duration = excluded.transfer_duration;

        insert into fare_rules(fare_id, route_id, origin_id, destination_id)
        select f_agency_id || '_' || sfr.fare_id, f_agency_id || '_' || nullif(sfr.route_id, ''),
               sfr.origin_id, sfr.destination_id
        from stage_fare_rules sfr
        where (f_agency_id || '_' || sfr.fare_id) = any(approved_ids)
          and exists (select 1 from stage_fares sf where sf.fare_id = sfr.fare_id);
    end if;

    truncate stage_fares, stage_fare_rules;
    delete from pending_import where id = 1;
    delete from fare_change_statuses where agency_id = f_agency_id;
    update agencies set last_published_at = NOW() where agency_id = f_agency_id;
    return coalesce(cardinality(approved_ids), 0);
end;
$$ language plpgsql;