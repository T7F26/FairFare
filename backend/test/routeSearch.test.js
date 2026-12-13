// Unit tests for Run Search: POST /api/search/routes (#71)
// The database is faked with t.mock, so these tests don't need Neon.

const test = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const pool = require("../src/db");
const app = require("../src/index");
const { applyDiscount } = require("../src/routeFare");

const SEARCH_URL = "/api/search/routes";

// Scarborough Town Centre to Union Station at 8:00 AM (acceptance test 1)
const validSearch = {
  start_lat: 43.7756,
  start_lon: -79.2579,
  end_lat: 43.6453,
  end_lon: -79.3806,
  departure_time: "08:00:00",
  travel_date: "2026-12-02",
};

const sampleRoute = {
  agency_1: "ttc",
  route_1: "1",
  depart_1: "08:05:00",
  arrive_1: "08:40:00",
  agency_2: null,
  route_2: null,
  depart_2: null,
  arrive_2: null,
  transfer_stop: null,
  start_stop_name: "Scarborough Centre Station",
  end_stop_name: "Union Station",
  total_fare: null,
  fare_breakdown: [],
};

// Replace the database call and remember what the route sent to it.
function mockSearch(t, result) {
  const calls = [];
  t.mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    if (result instanceof Error) throw result;
    return { rows: result };
  });
  return calls;
}

// Replace the database call with separate route results and fare rows.
function mockSearchWithFares(t, routeRows, fareRows = []) {
  const calls = [];
  t.mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    if (routeRows instanceof Error) throw routeRows;
    if (/FROM fares/i.test(sql)) {
      return { rows: fareRows };
    }
    return { rows: routeRows };
  });
  return calls;
}

test("searches at the current Toronto time when departure_time is omitted", async (t) => {
  const calls = mockSearch(t, [sampleRoute]);
  const { departure_time: _time, ...search } = validSearch;
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-02T12:08:22Z"),
  });

  await request(app).post(SEARCH_URL).send(search).expect(200);

  assert.match(calls[0].sql, /find_routes/);
  assert.strictEqual(calls[0].params[4], "07:08:22");
});

test("returns the routes found for a valid search", async (t) => {
  const calls = mockSearch(t, [sampleRoute]);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.deepStrictEqual(response.body.routes, [
    {
      ...sampleRoute,
      total_fare: null,
      fare_breakdown: [],
      travel_time_minutes: 35,
      is_cheapest: false,
    },
  ]);
  assert.strictEqual(calls.length, 2);
  assert.match(calls[0].sql, /find_routes/);
  assert.deepStrictEqual(calls[0].params, [
    43.7756,
    -79.2579,
    43.6453,
    -79.3806,
    "08:00:00",
    "2026-12-02",
  ]);
});

test("returns NO_ROUTES_FOUND when no route runs at that time", async (t) => {
  mockSearch(t, []);

  const response = await request(app)
    .post(SEARCH_URL)
    .send({ ...validSearch, departure_time: "03:30:00" });

  assert.strictEqual(response.status, 404);
  assert.deepStrictEqual(response.body, {
    code: "NO_ROUTES_FOUND",
    message: "No routes found for this time.",
  });
});

test("rejects a search with a missing starting point or destination", async (t) => {
  const calls = mockSearch(t, [sampleRoute]);

  for (const field of ["start_lat", "start_lon", "end_lat", "end_lon"]) {
    const body = { ...validSearch };
    delete body[field];

    const response = await request(app).post(SEARCH_URL).send(body);

    assert.strictEqual(response.status, 400, `missing ${field}`);
    assert.strictEqual(response.body.code, "MISSING_FIELDS");
  }
  // No search runs when a field is missing.
  assert.strictEqual(calls.length, 0);
});

test("preserves a selected departure time when defaulting the date to Toronto", async (t) => {
  const calls = mockSearch(t, [sampleRoute]);
  const { travel_date: _unused, ...search } = validSearch;
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-01-02T02:37:45Z"),
  });

  await request(app)
    .post(SEARCH_URL)
    .send({ ...search, departure_time: "08:15" })
    .expect(200);

  assert.match(calls[0].sql, /find_routes/);
  assert.deepStrictEqual(calls[0].params.slice(4), ["08:15", "2026-01-01"]);
});

test("defaults both date and missing departure time in Toronto on a UTC host", async (t) => {
  const originalTimeZone = process.env.TZ;
  process.env.TZ = "UTC";
  t.after(() => {
    if (originalTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimeZone;
  });
  assert.strictEqual(
    new Intl.DateTimeFormat().resolvedOptions().timeZone,
    "UTC",
  );

  const calls = mockSearch(t, [sampleRoute]);
  const { departure_time: _time, travel_date: _date, ...search } = validSearch;
  t.mock.timers.enable({ apis: ["Date"] });

  for (const [instant, torontoTime, torontoDate] of [
    ["2026-01-02T02:37:45Z", "21:37:45", "2026-01-01"],
    ["2026-07-02T02:37:45Z", "22:37:45", "2026-07-01"],
    ["2026-07-02T04:00:05Z", "00:00:05", "2026-07-02"],
    ["2026-03-08T06:59:59Z", "01:59:59", "2026-03-08"],
    ["2026-03-08T07:00:00Z", "03:00:00", "2026-03-08"],
  ]) {
    t.mock.timers.setTime(Date.parse(instant));
    calls.length = 0;
    await request(app).post(SEARCH_URL).send(search).expect(200);

    assert.match(calls[0].sql, /find_routes/);
    assert.deepStrictEqual(
      calls[0].params.slice(4),
      [torontoTime, torontoDate],
      instant,
    );
  }
});

test("defaults empty departure times while preserving an explicit travel date", async (t) => {
  const calls = mockSearch(t, [sampleRoute]);
  const { departure_time: _time, ...search } = validSearch;
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-07-02T16:25:17Z"),
  });

  for (const departure_time of ["", "  ", null]) {
    calls.length = 0;
    await request(app)
      .post(SEARCH_URL)
      .send({ ...search, departure_time })
      .expect(200);

    assert.match(calls[0].sql, /find_routes/);
    assert.deepStrictEqual(calls[0].params.slice(4), [
      "12:25:17",
      validSearch.travel_date,
    ]);
  }
});

test("rejects malformed departure times before reading the database", async (t) => {
  const calls = mockSearch(t, [sampleRoute]);

  for (const departure_time of [
    ":00",
    "08",
    "24:00",
    "12:60",
    "08:30:60",
    "08:30Z",
    830,
    true,
    [],
  ]) {
    const response = await request(app)
      .post(SEARCH_URL)
      .send({ ...validSearch, departure_time, category_id: 5 })
      .expect(400);

    assert.strictEqual(
      response.body.code,
      "INVALID_DEPARTURE_TIME",
      JSON.stringify(departure_time),
    );
  }
  assert.strictEqual(calls.length, 0);
});

test("returns SEARCH_FAILED when the database search fails", async (t) => {
  mockSearch(t, new Error("database unavailable"));
  t.mock.method(console, "error", () => {});

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 500);
  assert.deepStrictEqual(response.body, {
    code: "SEARCH_FAILED",
    message: "An error occurred while searching for routes.",
  });
});

test("picks adult PRESTO fare and charges first agency for One Fare transfers", async (t) => {
  const transferRoute = {
    agency_1: "miway",
    route_1: "10",
    depart_1: "08:05:00",
    arrive_1: "08:40:00",
    agency_2: "ttc",
    route_2: "1",
    depart_2: "08:45:00",
    arrive_2: "09:15:00",
    transfer_stop: "Islington Station",
    start_stop_name: "Square One",
    end_stop_name: "Yonge-Bloor Station",
    total_fare: null,
  };

  const fares = [
    {
      fare_id: "ttc_youth",
      agency_id: "ttc",
      price: "2.30",
      payment_method: 0,
    },
    {
      fare_id: "ttc_adult_presto",
      agency_id: "ttc",
      price: "3.30",
      payment_method: 0,
    },
    {
      fare_id: "miway_adult_presto",
      agency_id: "miway",
      price: "3.10",
      payment_method: 0,
    },
  ];

  mockSearchWithFares(t, [transferRoute], fares);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].total_fare, 3.1);
});

test("charges GO Transit fare when GO is one of the One Fare agencies", async (t) => {
  const goTransferRoute = {
    agency_1: "ttc",
    route_1: "1",
    depart_1: "08:05:00",
    arrive_1: "08:30:00",
    agency_2: "gotransit",
    route_2: "LW",
    depart_2: "08:35:00",
    arrive_2: "09:05:00",
    transfer_stop: "Union Station",
    start_stop_name: "Bloor-Yonge Station",
    end_stop_name: "Exhibition GO",
    total_fare: null,
  };

  const fares = [
    {
      fare_id: "ttc_adult_presto",
      agency_id: "ttc",
      price: "3.30",
      payment_method: 0,
    },
    {
      fare_id: "go_adult_presto",
      agency_id: "gotransit",
      price: "6.40",
      payment_method: 0,
    },
  ];

  mockSearchWithFares(t, [goTransferRoute], fares);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].total_fare, 6.4);
});

test("charges one fare when both legs use the same agency", async (t) => {
  const sameAgencyRoute = {
    agency_1: "ttc",
    route_1: "1",
    depart_1: "08:05:00",
    arrive_1: "08:30:00",
    agency_2: "ttc",
    route_2: "2",
    depart_2: "08:35:00",
    arrive_2: "09:00:00",
    transfer_stop: "Bloor-Yonge Station",
    start_stop_name: "Finch Station",
    end_stop_name: "Kennedy Station",
    total_fare: null,
  };

  const fares = [
    {
      fare_id: "ttc_adult_presto",
      agency_id: "ttc",
      price: "3.30",
      payment_method: 0,
    },
  ];

  mockSearchWithFares(t, [sameAgencyRoute], fares);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].total_fare, 3.3);
});

test("returns null total_fare when a leg has no fare", async (t) => {
  const missingFareRoute = {
    agency_1: "ttc",
    route_1: "1",
    depart_1: "08:05:00",
    arrive_1: "08:30:00",
    agency_2: "yrt",
    route_2: "99",
    depart_2: "08:35:00",
    arrive_2: "09:10:00",
    transfer_stop: "Finch Station",
    start_stop_name: "Union Station",
    end_stop_name: "Richmond Hill Centre",
    total_fare: null,
  };

  const fares = [
    {
      fare_id: "ttc_adult_presto",
      agency_id: "ttc",
      price: "3.30",
      payment_method: 0,
    },
  ];

  mockSearchWithFares(t, [missingFareRoute], fares);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].total_fare, null);
});

// Rider category discounts (See Total Fare): route rows, fares, and the category's discounts.
function mockSearchWithDiscounts(
  t,
  routeRows,
  fareRows,
  discountRows,
  knownCategory = true,
) {
  const calls = [];
  t.mock.method(pool, "query", async (sql, params) => {
    calls.push({ sql, params });
    if (/FROM rider_categories/i.test(sql))
      return { rows: knownCategory ? [{ "?column?": 1 }] : [] };
    if (/FROM agency_discounts/i.test(sql)) return { rows: discountRows };
    if (/FROM fares/i.test(sql)) return { rows: fareRows };
    return { rows: routeRows };
  });
  return calls;
}

const ttcOnlyRoute = { ...sampleRoute, total_fare: null };
const ttcAndMiwayFares = [
  {
    fare_id: "ttc_adult_presto",
    agency_id: "ttc",
    price: "3.30",
    payment_method: 0,
  },
  {
    fare_id: "miway_adult_presto",
    agency_id: "miway",
    price: "3.50",
    payment_method: 0,
  },
];

test("applies the Low-Income discount to a TTC-only total", async (t) => {
  const calls = mockSearchWithDiscounts(t, [ttcOnlyRoute], ttcAndMiwayFares, [
    { agency_id: "ttc", discount_percentage: "36.36" },
  ]);

  const response = await request(app)
    .post(SEARCH_URL)
    .send({ ...validSearch, category_id: 6 });

  assert.strictEqual(response.status, 200);
  // $3.30 adult PRESTO fare with 36.36% off = $2.10, the TTC Fair Pass fare.
  assert.strictEqual(response.body.routes[0].total_fare, 2.1);
  const discountCall = calls.find((call) =>
    /FROM agency_discounts/i.test(call.sql),
  );
  assert.deepStrictEqual(discountCall.params, [6]);
});

test("uses the adult fare when no rider category is sent", async (t) => {
  const calls = mockSearchWithDiscounts(t, [ttcOnlyRoute], ttcAndMiwayFares, [
    { agency_id: "ttc", discount_percentage: "36.36" },
  ]);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].total_fare, 3.3);
  assert.ok(calls.every((call) => !/FROM agency_discounts/i.test(call.sql)));
});

test("applies the first agency's discount on a One Fare transfer", async (t) => {
  const miwayToTtc = {
    ...sampleRoute,
    agency_1: "miway",
    route_1: "10",
    agency_2: "ttc",
    route_2: "2",
    depart_2: "08:50:00",
    arrive_2: "09:10:00",
    transfer_stop: "Islington Station",
    total_fare: null,
  };
  mockSearchWithDiscounts(t, [miwayToTtc], ttcAndMiwayFares, [
    { agency_id: "miway", discount_percentage: "50.00" },
    { agency_id: "ttc", discount_percentage: "36.36" },
  ]);

  const response = await request(app)
    .post(SEARCH_URL)
    .send({ ...validSearch, category_id: 6 });

  assert.strictEqual(response.status, 200);
  // The trip starts on MiWay, so the rider pays MiWay's Low-Income fare: $3.50 with 50% off.
  assert.strictEqual(response.body.routes[0].total_fare, 1.75);
});

test("shows a free fare when the category rides free (Senior on MiWay)", async (t) => {
  const miwayOnly = {
    ...sampleRoute,
    agency_1: "miway",
    route_1: "10",
    total_fare: null,
  };
  mockSearchWithDiscounts(t, [miwayOnly], ttcAndMiwayFares, [
    { agency_id: "miway", discount_percentage: "100.00" },
  ]);

  const response = await request(app)
    .post(SEARCH_URL)
    .send({ ...validSearch, category_id: 5 });

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].total_fare, 0);
});

test("uses Senior for the current guest search without persisting it (#52)", async (t) => {
  const seniorCategoryId = 5;
  const calls = mockSearchWithDiscounts(
    t,
    [ttcOnlyRoute],
    [ttcAndMiwayFares[0]],
    [
      {
        agency_id: "ttc",
        discount_percentage: "31.82",
        category_name: "Senior",
      },
    ],
  );
  const connect = t.mock.method(pool, "connect", async () => {
    assert.fail("Guest searches do not open a separate database client");
  });

  const seniorSearch = await request(app)
    .post(SEARCH_URL)
    .send({ ...validSearch, category_id: seniorCategoryId })
    .expect(200);
  assert.strictEqual(seniorSearch.body.routes[0].total_fare, 2.25);
  assert.strictEqual(seniorSearch.headers["set-cookie"], undefined);

  const nextGuestSearch = await request(app)
    .post(SEARCH_URL)
    .send(validSearch)
    .expect(200);
  assert.strictEqual(nextGuestSearch.body.routes[0].total_fare, 3.3);
  assert.strictEqual(nextGuestSearch.headers["set-cookie"], undefined);

  const searchQuery = "SELECT * FROM find_routes($1, $2, $3, $4, $5, $6)";
  const fareQuery =
    "SELECT fare_id, price, payment_method, agency_id FROM fares WHERE agency_id = ANY($1) ORDER BY fare_id ASC";
  assert.deepStrictEqual(
    calls.map(({ sql }) => sql.trim().replace(/\s+/g, " ")),
    [
      "SELECT 1 FROM rider_categories WHERE category_id = $1",
      searchQuery,
      "SELECT d.agency_id, d.discount_percentage, c.category_name FROM agency_discounts d JOIN rider_categories c ON c.category_id = d.category_id WHERE d.category_id = $1",
      fareQuery,
      searchQuery,
      fareQuery,
    ],
  );
  assert.deepStrictEqual(calls[0].params, [seniorCategoryId]);
  assert.deepStrictEqual(calls[2].params, [seniorCategoryId]);
  assert.strictEqual(connect.mock.callCount(), 0);
});

test("rejects an unknown rider category without running the search", async (t) => {
  const calls = mockSearchWithDiscounts(
    t,
    [ttcOnlyRoute],
    ttcAndMiwayFares,
    [],
    false,
  );

  for (const categoryId of [999, "abc", -1]) {
    const response = await request(app)
      .post(SEARCH_URL)
      .send({ ...validSearch, category_id: categoryId });
    assert.strictEqual(response.status, 400, `category ${categoryId}`);
    assert.strictEqual(response.body.code, "INVALID_CATEGORY");
  }
  assert.ok(calls.every((call) => !/find_routes/.test(call.sql)));
});

test("rejects malformed and out-of-range category IDs without querying PostgreSQL", async (t) => {
  const calls = mockSearch(t, [sampleRoute]);

  for (const categoryId of [
    true,
    [5],
    {},
    0,
    -1,
    2.5,
    "1e0",
    " ",
    2147483648,
    "2147483648",
  ]) {
    const response = await request(app)
      .post(SEARCH_URL)
      .send({ ...validSearch, category_id: categoryId });
    assert.strictEqual(response.status, 400, JSON.stringify(categoryId));
    assert.strictEqual(response.body.code, "INVALID_CATEGORY");
  }
  assert.deepStrictEqual(calls, []);
});

test("applyDiscount rounds the discounted fare to cents", () => {
  assert.strictEqual(applyDiscount(3.3, 31.82), 2.25);
  assert.strictEqual(applyDiscount(3.3, 0), 3.3);
  assert.strictEqual(applyDiscount(3.3, undefined), 3.3);
  assert.strictEqual(applyDiscount(3.5, 100), 0);
});

test("sorts by fewest transfers, then by lowest fare as a tie-breaker", async (t) => {
  const routes = [
    { agency_1: "ttc", agency_2: "miway", route_1: "1", route_2: "2" },
    {
      agency_1: "ttc",
      agency_mid: "miway",
      agency_2: "gotransit",
      route_1: "1",
      route_2: "3",
    },
    { agency_1: "miway", agency_2: "yrt", route_1: "1", route_2: "4" },
    { agency_1: "ttc", route_1: "1" },
  ];

  const fares = [
    {
      agency_id: "ttc",
      fare_id: "ttc_adult",
      price: "3.30",
      payment_method: "0",
    },
    {
      agency_id: "miway",
      fare_id: "miway_adult",
      price: "3.50",
      payment_method: "0",
    },
    {
      agency_id: "yrt",
      fare_id: "yrt_adult",
      price: "4.00",
      payment_method: "0",
    },
    {
      agency_id: "gotransit",
      fare_id: "go_adult",
      price: "6.40",
      payment_method: "0",
    },
  ];

  mockSearchWithFares(t, routes, fares);

  const response = await request(app)
    .post(SEARCH_URL)
    .send({
      ...validSearch,
      sort_by: "fewest-transfers",
    });

  assert.strictEqual(response.status, 200);

  assert.strictEqual(response.body.routes[0].transfer_count, 0);
  assert.strictEqual(response.body.routes[0].total_fare, 3.3);

  assert.strictEqual(response.body.routes[1].transfer_count, 1);
  assert.strictEqual(response.body.routes[1].total_fare, 3.3);

  assert.strictEqual(response.body.routes[2].transfer_count, 1);
  assert.strictEqual(response.body.routes[2].total_fare, 3.5);

  assert.strictEqual(response.body.routes[3].transfer_count, 2);
  assert.strictEqual(response.body.routes[3].total_fare, 6.4);
});
test("sends vehicle types (Bus/Train) for each leg", async (t) => {
  const multiRoute = {
    agency_1: "ttc",
    route_1: "16",
    route_type_1: 3,
    depart_1: "08:00:00",
    arrive_1: "08:20:00",
    agency_2: "gotransit",
    route_2: "LW",
    route_type_2: 2,
    depart_2: "08:30:00",
    arrive_2: "09:00:00",
    start_stop_name: "Scarborough Centre",
    end_stop_name: "Union Station",
    transfer_stop: "Union Station",
    total_fare: null,
    fare_breakdown: [],
  };

  const fares = [
    {
      fare_id: "ttc_adult",
      agency_id: "ttc",
      price: "3.30",
      payment_method: 0,
    },
    {
      fare_id: "go_adult",
      agency_id: "gotransit",
      price: "6.40",
      payment_method: 0,
    },
  ];
  mockSearchWithFares(t, [multiRoute], fares);
  const response = await request(app).post(SEARCH_URL).send(validSearch);
  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.body.routes[0].type_1, "Bus");
  assert.strictEqual(response.body.routes[0].type_2, "Train");
});

test("sends vehicle types for all three rides including the middle ride #191", async (t) => {
  const route = {
    agency_1: "ttc",
    route_1: "939",
    route_type_1: 3,
    depart_1: "08:00:00",
    arrive_1: "08:20:00",

    agency_mid: "miway",
    route_mid: "26",
    route_type_mid: 3,
    depart_mid: "08:30:00",
    arrive_mid: "08:50:00",

    agency_2: "gotransit",
    route_2: "LW",
    route_type_2: 2,
    depart_2: "09:00:00",
    arrive_2: "09:30:00",

    start_stop_name: "Scarborough Centre",
    end_stop_name: "Union Station",
    transfer_stop_1: "Square One",
    transfer_stop_2: "Port Credit GO",
  };

  const fares = [
    {
      fare_id: "ttc_adult",
      agency_id: "ttc",
      price: "3.30",
      payment_method: 0,
    },
    {
      fare_id: "go_adult",
      agency_id: "gotransit",
      price: "6.40",
      payment_method: 0,
    },
  ];

  mockSearchWithFares(t, [route], fares);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);

  const result = response.body.routes[0];

  assert.strictEqual(result.type_1, "Bus");
  assert.strictEqual(result.type_mid, "Bus");
  assert.strictEqual(result.type_2, "Train");

  assert.strictEqual(result.route_1, "939");
  assert.strictEqual(result.route_mid, "26");
  assert.strictEqual(result.route_2, "LW");
});

test("converts Streetcar and Subway train and handles unknown vehicle types #191", async (t) => {
  const routes = [
    {
      agency_1: "ttc",
      route_1: "510",
      route_type_1: 0,
      depart_1: "08:00:00",
      arrive_1: "08:20:00",
      start_stop_name: "Spadina",
      end_stop_name: "Union Station",
    },
    {
      agency_1: "ttc",
      route_1: "1",
      route_type_1: 1,
      depart_1: "08:30:00",
      arrive_1: "08:50:00",
      start_stop_name: "Finch",
      end_stop_name: "Union Station",
    },
    {
      agency_1: "ttc",
      route_1: "999",
      route_type_1: 99,
      depart_1: "09:00:00",
      arrive_1: "09:20:00",
      start_stop_name: "Unknown Stop",
      end_stop_name: "Union Station",
    },
  ];

  const fares = [
    {
      fare_id: "ttc_adult",
      agency_id: "ttc",
      price: "3.30",
      payment_method: 0,
    },
  ];

  mockSearchWithFares(t, routes, fares);

  const response = await request(app).post(SEARCH_URL).send(validSearch);

  assert.strictEqual(response.status, 200);

  const results = response.body.routes;

  assert.strictEqual(results.length, 3);

  assert.strictEqual(
    results.find((route) => route.route_1 === "510").type_1,
    "Streetcar",
  );

  assert.strictEqual(
    results.find((route) => route.route_1 === "1").type_1,
    "Subway train",
  );

  assert.strictEqual(
    results.find((route) => route.route_1 === "999").type_1,
    "Unknown",
  );
});
