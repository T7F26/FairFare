"use strict";

const assert = require("node:assert/strict");
const { randomUUID, scryptSync } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");
const { Pool } = require("pg");
const request = require("supertest");
const app = require("../src/index");
const appPool = require("../src/db");

const databaseUrl = process.env.FAIRFARE_AUTH_TEST_DATABASE_URL;

const route = {
  start_name: "Union Station",
  start_lat: 43.6453218,
  start_lon: -79.3809876,
  end_name: "Dundas Station",
  end_lat: 43.6561234,
  end_lon: -79.3804321,
};

const storedRoute = {
  start_name: "Union Station",
  start_lat: "43.645322",
  start_lon: "-79.380988",
  end_name: "Dundas Station",
  end_lat: "43.656123",
  end_lon: "-79.380432",
};

test(
  "authentication and saved routes use isolated PostgreSQL (#308)",
  {
    skip:
      !databaseUrl &&
      "Set FAIRFARE_AUTH_TEST_DATABASE_URL for an isolated PostgreSQL test database.",
  },
  async (t) => {
    const url = new URL(databaseUrl);
    assert.ok(
      ["postgres:", "postgresql:"].includes(url.protocol) &&
        url.hostname === "127.0.0.1" &&
        url.port &&
        !url.search &&
        !url.hash &&
        /^\/fairfare_auth_test_[a-z0-9_]+$/.test(url.pathname),
      "Use a dedicated fairfare_auth_test_* database on a loopback PostgreSQL instance.",
    );

    const schema = "save_route_test_" + randomUUID().replaceAll("-", "");
    const connection = {
      connectionString: databaseUrl,
      connectionTimeoutMillis: 5000,
    };
    const control = new Pool(connection);
    const db = new Pool({ ...connection, options: "-c search_path=" + schema });
    let schemaCreated = false;
    t.after(async () => {
      try {
        await db.end();
        if (schemaCreated)
          await control.query("DROP SCHEMA " + schema + " CASCADE");
      } finally {
        await control.end();
      }
    });

    await control.query("CREATE SCHEMA " + schema);
    schemaCreated = true;
    t.mock.method(appPool, "query", (...args) => db.query(...args));
    for (const file of ["agencies.sql", "initialsetup.sql", "auth_alter.sql"]) {
      const sql = await readFile(
        path.join(__dirname, "..", "scripts", file),
        "utf8",
      );
      await db.query(sql);
    }

    async function signUp() {
      const email = randomUUID() + "@example.test";
      const password = randomUUID();
      const { body } = await request(app)
        .post("/api/auth/signup")
        .send({ email, password })
        .expect(201);
      return { email, password, user: body };
    }

    async function logIn({ email, password }) {
      const { body } = await request(app)
        .post("/api/auth/login")
        .send({ email, password })
        .expect(200);
      assert.ok(
        typeof body.token === "string" && body.token.length > 0,
        "Login returns a session token",
      );
      return body;
    }

    function saveRoute(token, data = route) {
      const call = request(app).post("/api/favorites");
      if (token) call.set("Authorization", "Bearer " + token);
      return call.send(data);
    }

    async function readFavorites(userId) {
      const { rows } = await db.query(
        `SELECT journey_id, user_id, start_name, start_lat, start_lon, end_name, end_lat, end_lon
       FROM favorites WHERE user_id = $1 ORDER BY journey_id`,
        [userId],
      );
      return rows;
    }

    await t.test(
      "signup stores a salted scrypt hash and rejects duplicate email without inserting",
      async () => {
        const { email, password, user } = await signUp();
        assert.ok(Number.isInteger(user.user_id));
        assert.deepEqual(Object.keys(user).sort(), [
          "email",
          "user_id",
          "username",
        ]);
        assert.equal(user.email, email);
        assert.equal(user.username, email);

        const duplicate = await request(app)
          .post("/api/auth/signup")
          .send({ email, password: randomUUID() })
          .expect(409);
        assert.equal(duplicate.body.error, "This email is already registered");

        const { rows } = await db.query(
          "SELECT user_id, password_hash FROM users WHERE email = $1",
          [email],
        );
        assert.equal(rows.length, 1);
        assert.equal(rows[0].user_id, user.user_id);
        const [salt, key, ...extra] = rows[0].password_hash.split(":");
        assert.equal(extra.length, 0);
        assert.ok(
          /^[0-9a-f]{32}$/.test(salt),
          "The salt must be 16 bytes encoded in hex",
        );
        assert.ok(
          /^[0-9a-f]{128}$/.test(key),
          "The derived key must be 64 bytes encoded in hex",
        );
        assert.ok(
          key === scryptSync(password, salt, 64).toString("hex"),
          "Stored key matches scrypt",
        );
        assert.ok(
          !rows[0].password_hash.includes(password),
          "Stored hash does not contain the password",
        );
      },
    );

    await t.test(
      "login binds the session to the correct account and wrong credentials create no session",
      async () => {
        const account = await signUp();
        const wrong = await request(app)
          .post("/api/auth/login")
          .send({ email: account.email, password: randomUUID() })
          .expect(401);
        assert.equal(wrong.body.error, "Wrong email or password");
        assert.ok(
          !Object.hasOwn(wrong.body, "token"),
          "Wrong credentials must not return a token",
        );

        const before = await db.query(
          "SELECT user_id FROM sessions WHERE user_id = $1",
          [account.user.user_id],
        );
        assert.deepEqual(before.rows, []);

        const session = await logIn(account);
        assert.equal(session.email, account.email);
        assert.equal(session.user_id, account.user.user_id);
        const { rows } = await db.query(
          "SELECT user_id FROM sessions WHERE token = $1",
          [session.token],
        );
        assert.deepEqual(rows, [{ user_id: account.user.user_id }]);
      },
    );

    await t.test(
      "logout deletes the session and its token can no longer save a route",
      async () => {
        const account = await signUp();
        const { token } = await logIn(account);
        await request(app)
          .post("/api/auth/logout")
          .set("Authorization", "Bearer " + token)
          .expect(204);

        const result = await db.query(
          "SELECT 1 FROM sessions WHERE token = $1",
          [token],
        );
        assert.equal(result.rowCount, 0);
        assert.equal(
          (await saveRoute(token).expect(401)).body.error,
          "Not logged in",
        );
        assert.deepEqual(await readFavorites(account.user.user_id), []);
      },
    );

    await t.test(
      "saving a route persists names and coordinates once for the authenticated account",
      async () => {
        const { token, user_id: userId } = await logIn(await signUp());
        const { body } = await saveRoute(token).expect(201);
        assert.ok(Number.isInteger(body.journey_id));
        assert.equal(body.user_id, userId);
        assert.deepEqual(await readFavorites(userId), [
          { journey_id: body.journey_id, user_id: userId, ...storedRoute },
        ]);

        const duplicate = await saveRoute(token).expect(409);
        assert.equal(duplicate.body.error, "This route is already saved");
        assert.deepEqual(await readFavorites(userId), [
          { journey_id: body.journey_id, user_id: userId, ...storedRoute },
        ]);
      },
    );

    await t.test(
      "missing and invalid tokens return 401 without adding saved routes",
      async () => {
        const { rows: before } = await db.query(
          "SELECT * FROM favorites ORDER BY journey_id",
        );
        assert.equal(
          (await saveRoute().expect(401)).body.error,
          "Not logged in",
        );
        assert.equal(
          (await saveRoute(randomUUID()).expect(401)).body.error,
          "Not logged in",
        );
        const { rows: after } = await db.query(
          "SELECT * FROM favorites ORDER BY journey_id",
        );
        assert.deepEqual(after, before);
      },
    );

    await t.test(
      "two accounts can save the same route independently",
      async () => {
        const first = await logIn(await signUp());
        const second = await logIn(await signUp());
        const firstSave = await saveRoute(first.token).expect(201);
        const secondSave = await saveRoute(second.token).expect(201);

        assert.notEqual(firstSave.body.journey_id, secondSave.body.journey_id);
        assert.deepEqual(await readFavorites(first.user_id), [
          {
            journey_id: firstSave.body.journey_id,
            user_id: first.user_id,
            ...storedRoute,
          },
        ]);
        assert.deepEqual(await readFavorites(second.user_id), [
          {
            journey_id: secondSave.body.journey_id,
            user_id: second.user_id,
            ...storedRoute,
          },
        ]);
      },
    );

    await t.test(
      "a user ID in the request body cannot assign a saved route to another account",
      async () => {
        const authenticated = await logIn(await signUp());
        const { user: other } = await signUp();

        const { body } = await saveRoute(authenticated.token, {
          ...route,
          user_id: other.user_id,
        }).expect(201);

        assert.equal(body.user_id, authenticated.user_id);
        assert.deepEqual(await readFavorites(authenticated.user_id), [
          {
            journey_id: body.journey_id,
            user_id: authenticated.user_id,
            ...storedRoute,
          },
        ]);
        assert.deepEqual(await readFavorites(other.user_id), []);
      },
    );
  },
);
