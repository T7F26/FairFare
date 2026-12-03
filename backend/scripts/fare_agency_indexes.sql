-- Indexes for looking up each agency's fare on a route.

-- Find an agency's fares (and its adult PRESTO fare) without scanning every fare.
create index if not exists idx_fares_agency
on fares(agency_id);

-- Find the discount for one rider category and one agency in a single lookup.
create index if not exists idx_agency_discounts_category_agency
on agency_discounts(category_id, agency_id);

-- Find which agency runs a route when building each route's fare lines.
create index if not exists idx_routes_agency
on routes(agency_id);
