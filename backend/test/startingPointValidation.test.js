"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateStartingPoint } = require("../src/validation/startingPoint");

const place = {
  id: "fixture.place",
  type: "place",
  name: "Scarborough Town Centre",
  lat: 43.7764,
  lon: -79.2577,
};
const address = {
  id: "fixture.address",
  type: "address",
  name: "100 Queen Street West, Toronto",
  lat: 43.6534,
  lon: -79.3842,
};
const stop = {
  id: "ttc_fixture-stop",
  type: "stop",
  name: "Fixture TTC stop",
  lat: 43.6388,
  lon: -79.3814,
};

const notFound = {
  code: "LOCATION_NOT_FOUND",
  message: "Location not found",
  statusCode: 404,
};
const outsideArea = {
  code: "OUTSIDE_SERVICE_AREA",
  message: "FairFare only covers the GTA",
  statusCode: 400,
};

for (const { id, type, name, lat, lon } of [place, address, stop]) {
  test(`accepts a resolved ${type} with confirmed coverage`, async () => {
    const location = { id, type, name, lat, lon };
    const result = await validateStartingPoint(
      { id, type },
      {
        resolveLocation: async (key) => {
          assert.deepEqual(key, { id, type });
          return { ...location, providerData: "discarded" };
        },
        isWithinServiceArea: async (candidate) => {
          assert.deepEqual(candidate, location);
          return true;
        },
      },
    );

    assert.deepEqual(result, location);
  });
}

test("rejects blank or missing selections without contacting a provider", async (t) => {
  const resolveLocation = t.mock.fn();
  const isWithinServiceArea = t.mock.fn();
  const providers = { resolveLocation, isWithinServiceArea };

  for (const value of [
    null,
    undefined,
    "",
    {},
    { id: "  ", type: "address" },
    { id: "x", type: "other" },
  ]) {
    await assert.rejects(
      () => validateStartingPoint(value, providers),
      notFound,
    );
  }
  assert.equal(resolveLocation.mock.callCount(), 0);
  assert.equal(isWithinServiceArea.mock.callCount(), 0);
});

test("rejects a nonexistent location without performing a coverage lookup", async (t) => {
  const isWithinServiceArea = t.mock.fn();
  await assert.rejects(
    () =>
      validateStartingPoint(
        { id: "fixture.unknown", type: "place" },
        {
          resolveLocation: async () => null,
          isWithinServiceArea,
        },
      ),
    notFound,
  );
  assert.equal(isWithinServiceArea.mock.callCount(), 0);
});

test("rejects Ottawa and other resolved locations the coverage provider reports as unsupported", async () => {
  const ottawa = {
    id: "fixture.ottawa",
    type: "address",
    name: "110 Laurier Avenue West, Ottawa",
    lat: 45.4208,
    lon: -75.6905,
  };
  // The second fixture looks like a GTA address, but its authoritative coverage result is false.
  for (const location of [ottawa, address]) {
    await assert.rejects(
      () =>
        validateStartingPoint(
          { id: location.id, type: location.type },
          {
            resolveLocation: async () => location,
            isWithinServiceArea: async () => false,
          },
        ),
      outsideArea,
    );
  }
});

test("uses trusted coordinates and name instead of client-supplied location details", async () => {
  await assert.rejects(
    () =>
      validateStartingPoint(
        { ...address, lat: 0, lon: 0, name: "Spoofed address" },
        {
          resolveLocation: async (selection) => {
            assert.deepEqual(selection, { id: address.id, type: address.type });
            return address;
          },
          isWithinServiceArea: async (location) => {
            assert.deepEqual(location, address);
            return false;
          },
        },
      ),
    outsideArea,
  );
});

test("rejects inconsistent and malformed provider results as technical failures", async (t) => {
  const isWithinServiceArea = t.mock.fn();
  for (const invalid of [
    undefined,
    { ...place, id: "fixture.different" },
    { ...place, type: "stop" },
    { ...place, name: " " },
    { ...place, lat: "43.7764" },
    { ...place, lat: 90.01 },
    { ...place, lon: -180.01 },
    { ...place, lon: Infinity },
    { id: place.id, type: place.type, name: place.name },
  ]) {
    await assert.rejects(
      () =>
        validateStartingPoint(place, {
          resolveLocation: async () => invalid,
          isWithinServiceArea,
        }),
      TypeError,
    );
  }
  assert.equal(isWithinServiceArea.mock.callCount(), 0);
});

test("distinguishes an unavailable coverage result from an out-of-area result", async () => {
  await assert.rejects(
    () =>
      validateStartingPoint(place, {
        resolveLocation: async () => place,
        isWithinServiceArea: async () => undefined,
      }),
    TypeError,
  );
});

test("propagates resolver and coverage failures for the caller to handle", async () => {
  const failure = new Error("Provider request failed");
  const unavailable = async () => {
    throw failure;
  };
  const steps = [
    { resolveLocation: unavailable, isWithinServiceArea: async () => true },
    { resolveLocation: async () => place, isWithinServiceArea: unavailable },
  ];

  for (const providers of steps) {
    await assert.rejects(
      () => validateStartingPoint(place, providers),
      (error) => error === failure,
    );
  }
});

test("forwards a cancellation signal and skips coverage after a canceled resolve", async (t) => {
  const controller = new AbortController();
  const isWithinServiceArea = t.mock.fn();

  await assert.rejects(
    () =>
      validateStartingPoint(
        place,
        {
          resolveLocation: async (_selection, { signal }) => {
            assert.equal(signal, controller.signal);
            controller.abort();
            return place;
          },
          isWithinServiceArea,
        },
        { signal: controller.signal },
      ),
    { name: "AbortError" },
  );
  assert.equal(isWithinServiceArea.mock.callCount(), 0);
});
