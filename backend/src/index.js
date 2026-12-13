"use strict";
// FairFare Backend

// Load environment variables before the database connection
require("dotenv").config();

const crypto = require("crypto");
const auth = require("./auth");
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const pool = require("./db");

// Keep the module objects (not destructured) so the unit tests can mock them
const gtfs = require("./validation/gtfs");
const gtfsImport = require("./gtfsImport");
const fareChanges = require("./fareChanges");
const riderCategories = require("./riderCategories");
const {
  attachRouteFares,
  compareRoutesByLowestFare,
  markCheapestRoutes,
} = require("./routeFare");
const { estimateTaxiFare } = require("./taxiEstimate");
const fareTestRunner = require("./fareTestRunner");
const routePath = require("./routePath");

// Use one Toronto clock for the search date and time, including at midnight.
const TORONTO_ROUTE_CLOCK = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const DEPARTURE_TIME_FORMAT = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

const app = express();

// Note: Admin Log In is in the backlog. Add authentication and admin authorization
// before enabling this endpoint in production.
const MAX_UPLOAD_MB = 50;
const BYTES_PER_MB = 1024 * 1024;

// GTFS ZIP upload configuration
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_MB * BYTES_PER_MB,
    files: 1,
    fields: 1,
  },
});

// Middleware
app.use(cors());
app.use(express.json());

// Agency display names (from the dropdown) -> database IDs
const AGENCY_IDS = {
  TTC: "ttc",
  "GO Transit": "gotransit",
  MiWay: "miway",
  "York Region Transit": "yrt",
  "Brampton Transit": "brampton_transit",
  "Durham Region Transit": "durham_region_transit",
};

// Agency names that can appear in each agency's GTFS agency.txt
const AGENCY_NAMES = {
  ttc: ["Toronto Transit Commission", "TTC"],
  gotransit: ["GO Transit", "GO Transit (Metrolinx)"],
  miway: ["MiWay"],
  yrt: ["York Region Transit", "YRT"],
  brampton_transit: ["Brampton Transit"],
  durham_region_transit: ["Durham Region Transit"],
};

// Backend and database connection test
app.get("/api/test", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW() AS current_time");
    res.json({
      status: "ok",
      message: "FairFare backend is running!",
      database: "Connected",
      time: result.rows[0].current_time,
    });
  } catch (error) {
    console.error("Database connection error:", error);
    res.status(500).json({
      status: "error",
      message: "Database connection failed",
    });
  }
});

// See Rider Categories: fetch categories, discounts, and proof requirements - Issue #40
app.get("/api/rider-categories", async (req, res) => {
  try {
    const categories = await riderCategories.listRiderCategories();
    return res.status(200).json(categories);
  } catch (error) {
    console.error("Loading rider categories failed:", error);
    return res.status(500).json({
      code: "RIDER_CATEGORIES_FAILED",
      message: "Could not load rider categories.",
    });
  }
});

// Note: restore administrator authentication and authorization when Admin Log In is built.
app.patch(
  "/api/admin/rider-categories/:categoryId/discounts/:agencyId",
  async (req, res) => {
    // Enable unauthenticated writes only on an access-controlled test deployment.
    if (process.env.FAIRFARE_ENABLE_TEST_DISCOUNT_WRITES !== "true") {
      return res.status(503).json({
        code: "DISCOUNT_TEST_WRITES_DISABLED",
        message: "Discount editing is disabled outside the test deployment.",
      });
    }

    try {
      const discount = await riderCategories.updateRiderDiscount(
        req.params.categoryId,
        req.params.agencyId,
        req.body?.discount_percentage,
      );
      return res
        .status(200)
        .json({ ...discount, message: `${discount.category_name} updated` });
    } catch (error) {
      if (error.statusCode) {
        return res
          .status(error.statusCode)
          .json({ code: error.code, message: error.message });
      }
      console.error("Updating rider discount failed:", error);
      return res.status(500).json({
        code: "DISCOUNT_UPDATE_FAILED",
        message: "Could not update the discount.",
      });
    }
  },
);

// GTFS Upload and Import - Issue #16
app.post("/api/admin/import", (req, res) => {
  upload.single("file")(req, res, async (uploadError) => {
    // Handle upload errors
    if (uploadError) {
      if (uploadError.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({
          code: "FILE_TOO_LARGE",
          message: `File is too large. Maximum size is ${MAX_UPLOAD_MB} MB.`,
        });
      }
      return res.status(400).json({
        code: "FILE_UNREADABLE",
        message: "File could not be read.",
      });
    }

    try {
      // Make sure a file was uploaded
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({
          code: "FILE_UNREADABLE",
          message: "Please choose a GTFS ZIP file.",
        });
      }

      // Convert the selected agency to its database ID
      const selectedAgency = String(req.body?.agency || "").trim();
      const agencyId =
        AGENCY_IDS[selectedAgency] ||
        (AGENCY_NAMES[selectedAgency] ? selectedAgency : null);

      if (!agencyId) {
        return res.status(400).json({
          code: "AGENCY_MISMATCH",
          message: "Please choose a valid agency.",
        });
      }

      // Check that the selected agency exists in the database
      const agencyResult = await pool.query(
        "SELECT agency_id, agency_name FROM agencies WHERE agency_id = $1",
        [agencyId],
      );
      if (agencyResult.rowCount === 0) {
        return res.status(400).json({
          code: "AGENCY_MISMATCH",
          message: "Selected agency was not found.",
        });
      }

      // Match the agency in the uploaded file to the selected agency
      const agencyMatcher = async (agencies) => {
        const validNames = [
          ...(AGENCY_NAMES[agencyId] || []),
          agencyResult.rows[0].agency_name,
        ].map((name) => name.toLowerCase());

        return (
          agencies.length > 0 &&
          agencies.every((agency) => {
            const fileAgencyId = String(agency.agency_id || "")
              .trim()
              .toLowerCase();
            const fileAgencyName = String(agency.agency_name || "")
              .trim()
              .toLowerCase();
            return (
              fileAgencyId === agencyId || validNames.includes(fileAgencyName)
            );
          })
        );
      };

      // Validate the ZIP before writing anything to the database
      const validated = await gtfs.validateGtfsUpload(req.file.buffer, {
        agencyMatcher,
      });

      // Save the validated records using the staging tables
      const imported = await gtfsImport.importGtfs(validated, agencyId);

      return res.status(200).json({ valid: true, ...imported });
    } catch (error) {
      // GTFS validation errors (not GTFS, wrong agency, etc.)
      if (
        typeof error.toJSON === "function" &&
        typeof error.code === "string"
      ) {
        return res.status(400).json(error.toJSON());
      }

      // Database or unexpected errors (the transaction is rolled back)
      console.error("GTFS import failed:", error);
      return res.status(500).json({
        code: "IMPORT_FAILED",
        message: "GTFS import failed. No changes were saved.",
      });
    }
  });
});

// Review Updates: fare changes in the latest pending import - Issue #23
app.get("/api/admin/fare-changes", async (req, res) => {
  try {
    const result = await fareChanges.listFareChanges();
    return res.status(200).json(result);
  } catch (error) {
    console.error("Loading fare changes failed:", error);
    return res.status(500).json({
      code: "FARE_CHANGES_FAILED",
      message: "Could not load fare changes.",
    });
  }
});

// Approve, reject, or undo a fare change status - Issue #28 / Issue #250
app.patch("/api/admin/fare-changes/:fareId/status", async (req, res) => {
  try {
    const reason = req.body?.reason ?? req.body?.rejectionReason ?? null;
    const result = await fareChanges.setFareChangeStatus(
      req.params.fareId,
      req.body?.status,
      reason,
    );
    return res.status(200).json(result);
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        code: error.code,
        message: error.message,
      });
    }
    console.error("Updating fare change status failed:", error);
    return res.status(500).json({
      code: "FARE_STATUS_UPDATE_FAILED",
      message: "Could not save fare change status.",
    });
  }
});

app.post("/api/admin/fare-changes/publish", async (req, res) => {
  try {
    const result = await fareChanges.publishFareChanges();
    return res.status(200).json(result);
  } catch (error) {
    if (error.message && error.message.includes("No approved changes")) {
      return res.status(400).json({
        code: "NO_APPROVED_CHANGES",
        message: "Cannot publish. There are no approved changes.",
      });
    }
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        code: error.code,
        message: error.message,
      });
    }
    console.error("Publishing fare changes failed:", error);
    return res.status(500).json({
      code: "FARE_PUBLISH_FAILED",
      message: "Could not publish fare changes.",
    });
  }
});

app.post("/api/admin/schedules/publish", async (req, res) => {
  const importId = req.body?.importId;
  if (
    typeof importId !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(importId)
  ) {
    return res.status(400).json({
      code: "INVALID_IMPORT_ID",
      message: "A valid import ID is required.",
    });
  }

  try {
    const {
      rows: [{ agency_id: agencyId }],
    } = await pool.query("SELECT publish_schedule($1::uuid) AS agency_id", [
      importId,
    ]);
    return res.status(200).json({ status: "published", agencyId });
  } catch (error) {
    if (error.code === "P0002") {
      return res.status(404).json({
        code: "NO_PENDING_IMPORT",
        message: "No pending GTFS import found.",
      });
    }
    if (error.code === "FF001") {
      return res.status(409).json({
        code: "IMPORT_REPLACED",
        message:
          "The pending import changed. Review the latest import before publishing.",
      });
    }
    if (error.code === "FF002") {
      return res.status(409).json({
        code: "SCHEDULE_NOT_PUBLISHABLE",
        message: "No schedule-only import is ready to publish.",
      });
    }
    console.error("Publishing schedule failed:", error);
    return res.status(500).json({
      code: "SCHEDULE_PUBLISH_FAILED",
      message: "Could not publish schedule data.",
    });
  }
});

// Fare Tests: list saved test trips and create a new test trip - Issue #110 / Bug #477
app.get("/api/fare-tests", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        ft.test_id,
        ft.category_id,
        rc.category_name AS category_name,
        ft.origin_stop_id,
        s1.stop_name AS origin_stop_name,
        ft.destination_stop_id,
        s2.stop_name AS destination_stop_name,
        ft.payment_method,
        ft.official_fare,
        ft.calculated_fare,
        ft.result,
        ft.tested_at
      FROM fare_test ft
      LEFT JOIN rider_categories rc ON rc.category_id = ft.category_id
      LEFT JOIN stops s1 ON s1.stop_id = ft.origin_stop_id
      LEFT JOIN stops s2 ON s2.stop_id = ft.destination_stop_id
      ORDER BY ft.test_id DESC
    `);
    return res.status(200).json(result.rows);
  } catch (error) {
    console.error("Loading fare tests failed:", error);
    return res.status(500).json({ error: "Could not load fare tests." });
  }
});

app.post("/api/fare-tests", async (req, res) => {
  try {
    const {
      origin_stop_id,
      destination_stop_id,
      category_id,
      payment_method,
      official_fare,
    } = req.body;

    const cleanOriginStopId =
      typeof origin_stop_id === "string" ? origin_stop_id.trim() : "";
    const cleanDestinationStopId =
      typeof destination_stop_id === "string" ? destination_stop_id.trim() : "";
    const parsedCategoryId = Number(category_id);
    const parsedPaymentMethod = Number(payment_method);

    const isEmptyFare =
      official_fare === undefined ||
      official_fare === null ||
      (typeof official_fare === "string" && official_fare.trim() === "");

    const parsedOfficialFare = isEmptyFare ? Number.NaN : Number(official_fare);

    // An empty official fare gets its own message instead of being saved as $0.00 (task #111).
    if (isEmptyFare) {
      return res.status(400).json({ error: "Enter the official fare" });
    }

    if (
      !cleanOriginStopId ||
      !cleanDestinationStopId ||
      !Number.isInteger(parsedCategoryId) ||
      parsedCategoryId < 1 ||
      ![0, 1].includes(parsedPaymentMethod) ||
      isEmptyFare ||
      !Number.isFinite(parsedOfficialFare) ||
      parsedOfficialFare < 0
    ) {
      return res
        .status(400)
        .json({ error: "Missing or invalid fare test fields." });
    }

    const result = await pool.query(
      `INSERT INTO fare_test (
         category_id,
         origin_stop_id,
         destination_stop_id,
         payment_method,
         official_fare,
         tested_at
       )
       VALUES ($1, $2, $3, $4, $5, NOW())
       RETURNING *`,
      [
        parsedCategoryId,
        cleanOriginStopId,
        cleanDestinationStopId,
        parsedPaymentMethod,
        parsedOfficialFare,
      ],
    );

    return res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error && error.code === "23503") {
      return res
        .status(400)
        .json({ error: "Invalid category or stop reference." });
    }
    console.error("Saving fare test failed:", error);
    return res.status(500).json({ error: "Could not save fare test." });
  }
});

// Issue #115: Run one saved fare test.
app.post("/api/fare-tests/:id/run", async (req, res) => {
  try {
    const testId = Number(req.params.id);

    if (!Number.isSafeInteger(testId) || testId < 1) {
      return res.status(400).json({ error: "Invalid test ID." });
    }

    const result = await fareTestRunner.runFareTest(testId);

    if (!result) {
      return res.status(404).json({ error: "Fare test not found." });
    }

    return res.status(200).json(result);
  } catch (error) {
    console.error("Running fare test failed:", error);
    return res.status(500).json({ error: "Could not run fare test." });
  }
});

// Issue #115: Run all saved fare tests, with limited parallelism.
app.post("/api/fare-tests/run-all", async (req, res) => {
  try {
    const saved = await pool.query(
      "SELECT test_id FROM fare_test ORDER BY test_id",
    );

    const ids = saved.rows.map((row) => row.test_id);
    const results = new Array(ids.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < ids.length) {
        const index = cursor++;
        results[index] = await fareTestRunner.runFareTest(ids[index]);
      }
    };

    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, worker));

    return res.status(200).json({ results });
  } catch (error) {
    console.error("Running all fare tests failed:", error);
    return res.status(500).json({ error: "Could not run fare tests." });
  }
});

app.get("/api/stops/search", async (req, res) => {
  try {
    const query = req.query.q;
    if (!query || query.length < 3) return res.json([]);

    const result = await pool.query(
      `SELECT stop_id, stop_name, stop_lat, stop_lon
       FROM stops
       WHERE stop_name ILIKE $1
       LIMIT 5`,
      [`%${query}%`],
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Stop search failed:", error);
    res.status(500).json({ error: "Failed to search stops" });
  }
});
app.post("/api/auth/signup", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res
        .status(400)
        .json({ error: "Email and password are required." });
    }
    const existing = await pool.query(
      "SELECT user_id FROM users WHERE email = $1",
      [email],
    );
    if (existing.rows.length > 0) {
      return res
        .status(409)
        .json({ error: "This email is already registered" });
    }
    const passwordHash = await auth.hashPassword(password);
    const result = await pool.query(
      `INSERT INTO users (email, username, password_hash) 
      VALUES ($1, $1, $2) RETURNING user_id, email, username`,
      [email, passwordHash],
    );
    return res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error("Signup failed:", error);
    return res.status(500).json({ error: "Could not create account." });
  }
});
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res
        .status(400)
        .json({ error: "Email and password are required." });
    }
    const result = await pool.query(
      "SELECT user_id, password_hash FROM users WHERE email = $1",
      [email],
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Wrong email or password" });
    }
    const user = result.rows[0];
    const valid = await auth.verifyPassword(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: "Wrong email or password" });
    }
    const token = crypto.randomUUID();
    await pool.query("INSERT INTO sessions(token, user_id) VALUES($1, $2)", [
      token,
      user.user_id,
    ]);
    return res.status(200).json({ token, user_id: user.user_id, email });
  } catch (error) {
    console.error("Login failed:", error);
    return res.status(500).json({ error: "Could not log in." });
  }
});
app.post("/api/auth/logout", auth.authenticate, async (req, res) => {
  try {
    await pool.query("DELETE FROM sessions WHERE token = $1", [req.token]);
    return res.status(204).send();
  } catch (error) {
    console.error("Logout failed:", error);
    return res.status(500).json({ error: "Could not log out." });
  }
});
app.get("/api/favorites", auth.authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT journey_id, start_name, start_lat, start_lon, end_name, end_lat, end_lon, added_at FROM favorites WHERE user_id = $1 ORDER BY added_at DESC, journey_id DESC`,
      [req.user.user_id],
    );
    return res.status(200).json(result.rows);
  } catch (error) {
    console.error("Loading saved routes failed: ", error);
    return res.status(500).json({ error: "Could not load saved routes." });
  }
});
app.delete("/api/favorites/:journeyId", auth.authenticate, async (req, res) => {
  try {
    const journeyId = req.params.journeyId;
    const result = await pool.query(
      `DELETE FROM favorites WHERE journey_id = $1 AND user_id = $2`,
      [journeyId, req.user.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Saved route not found" });
    }
    return res.status(204).send();
  } catch (error) {
    console.error("Deleting saved route failed:", error);
    return res.status(500).json({ error: "Could not delete saved route." });
  }
});
app.post("/api/favorites", auth.authenticate, async (req, res) => {
  try {
    const { start_name, start_lat, start_lon, end_name, end_lat, end_lon } =
      req.body;
    if (!start_lat || !start_lon || !end_lat || !end_lon) {
      return res.status(400).json({ error: "Missing route coordinates." });
    }
    const check = await pool.query(
      `SELECT journey_id FROM favorites 
    WHERE user_id = $1 
    AND start_lat = ROUND($2::numeric, 6) AND start_lon = ROUND($3::numeric, 6)
    AND end_lat = ROUND($4::numeric, 6) AND end_lon = ROUND($5::numeric,6)`,
      [req.user.user_id, start_lat, start_lon, end_lat, end_lon],
    );
    if (check.rows.length > 0) {
      return res.status(409).json({ error: "This route is already saved" });
    }
    const insert = await pool.query(
      `INSERT INTO favorites (user_id, start_name, start_lat, start_lon, end_name, end_lat, end_lon)
      VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [
        req.user.user_id,
        start_name,
        start_lat,
        start_lon,
        end_name,
        end_lat,
        end_lon,
      ],
    );
    return res.status(201).json(insert.rows[0]);
  } catch (error) {
    console.error("Saving favorite failed:", error);
    return res.status(500).json({ error: "Could not save route." });
  }
});
app.get("/api/route-path", async (req, res) => {
  const legs = routePath.parseRoutePathLegs(req.query.legs);
  if (!legs) {
    return res.status(400).json({
      code: "INVALID_ROUTE_PATH_LEGS",
      message: "Provide one to three valid route legs.",
    });
  }

  try {
    const paths = await routePath.getRoutePath(legs);
    if (!paths) {
      return res.status(404).json({
        code: "ROUTE_PATH_NOT_FOUND",
        message: "The route path is unavailable for one or more legs.",
      });
    }
    return res.json({ legs: paths });
  } catch (error) {
    console.error("Route path lookup failed:", error);
    return res.status(500).json({
      code: "ROUTE_PATH_FAILED",
      message: "An error occurred while loading the route path.",
    });
  }
});

app.post("/api/search/routes", async (req, res) => {
  try {
    const {
      start_lat,
      start_lon,
      end_lat,
      end_lon,
      departure_time,
      travel_date,
      category_id,
      payment_method,
      sort_by,
    } = req.body;

    const parsedStartLat = Number(start_lat);
    const parsedStartLon = Number(start_lon);
    const parsedEndLat = Number(end_lat);
    const parsedEndLon = Number(end_lon);

    if (
      Number.isNaN(parsedStartLat) ||
      Number.isNaN(parsedStartLon) ||
      Number.isNaN(parsedEndLat) ||
      Number.isNaN(parsedEndLon)
    ) {
      return res.status(400).json({
        code: "MISSING_FIELDS",
        message: "Start and destination are required.",
      });
    }

    const selectedTime =
      typeof departure_time === "string"
        ? departure_time.trim()
        : departure_time;
    const useNow = selectedTime == null || selectedTime === "";
    if (
      !useNow &&
      (typeof selectedTime !== "string" ||
        !DEPARTURE_TIME_FORMAT.test(selectedTime))
    ) {
      return res.status(400).json({
        code: "INVALID_DEPARTURE_TIME",
        message: "Enter a valid departure time.",
      });
    }

    const toronto = Object.fromEntries(
      TORONTO_ROUTE_CLOCK.formatToParts(new Date()).map(({ type, value }) => [
        type,
        value,
      ]),
    );
    const searchTime = useNow
      ? `${toronto.hour}:${toronto.minute}:${toronto.second}`
      : selectedTime;
    const searchDate =
      travel_date || `${toronto.year}-${toronto.month}-${toronto.day}`;

    // Rider category is optional; without one the adult fare is used.
    let categoryId = null;

    if (
      category_id !== undefined &&
      category_id !== null &&
      category_id !== ""
    ) {
      // Accept integer JSON numbers or digit strings, within PostgreSQL's integer range.
      categoryId =
        typeof category_id === "string" && /^\d+$/.test(category_id)
          ? Number(category_id)
          : category_id;

      const known =
        Number.isInteger(categoryId) &&
        categoryId >= 1 &&
        categoryId <= 2147483647
          ? await pool.query(
              "SELECT 1 FROM rider_categories WHERE category_id = $1",
              [categoryId],
            )
          : { rows: [] };

      if (known.rows.length === 0) {
        return res.status(400).json({
          code: "INVALID_CATEGORY",
          message: "Choose a valid rider category.",
        });
      }
    }

    const result = await pool.query(
      "SELECT * FROM find_routes($1, $2, $3, $4, $5, $6)",
      [
        parsedStartLat,
        parsedStartLon,
        parsedEndLat,
        parsedEndLon,
        searchTime,
        searchDate,
      ],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        code: "NO_ROUTES_FOUND",
        message: "No routes found for this time.",
      });
    }

    const routesWithFares = markCheapestRoutes(
      await attachRouteFares(result.rows, {
        categoryId,
        // "presto" or "debit" = tap (One Fare transfers), "cash" = every ride charged.
        paymentMethod: String(payment_method || "presto")
          .trim()
          .toLowerCase(),
      }),
    );
    if (sort_by === "fewest-transfers") {
      routesWithFares.sort((a, b) => {
        if (a.transfer_count !== b.transfer_count) {
          return a.transfer_count - b.transfer_count;
        }
        return compareRoutesByLowestFare(a, b);
      });
    } else {
      routesWithFares.sort(compareRoutesByLowestFare);
    }
    return res.status(200).json({
      routes: routesWithFares,
      taxi_estimate: estimateTaxiFare(
        parsedStartLat,
        parsedStartLon,
        parsedEndLat,
        parsedEndLon,
      ),
    });
  } catch (error) {
    console.error("Route search failed: ", error);

    return res.status(500).json({
      code: "SEARCH_FAILED",
      message: "An error occurred while searching for routes.",
    });
  }
});
app.get("/api/admin/agencies", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT agency_id, agency_name, last_published_at AS last_updated
       FROM agencies 
       ORDER BY agency_name ASC`,
    );
    return res.status(200).json(result.rows);
  } catch (error) {
    console.error("Loading agency update dates failed:", error);
    return res.status(500).json({
      code: "AGENCIES_FETCH_FAILED",
      message: "Could not load agency update dates.",
    });
  }
});

// Start the server only when this file is run directly (not in tests)
if (require.main === module) {
  const port = process.env.PORT || 4000;

  app.listen(port, () => {
    console.log(`Backend listening on port ${port}`);
  });
}

module.exports = app;
