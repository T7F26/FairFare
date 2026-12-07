import { useEffect, useRef, useState } from "react";
import "./StartingPointInput.css";
import { PRESTO, getOfficialFareMessage, findAdultCategoryId } from "./fareTestForm.js";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";

function StopSuggestionInput({ id, label, value, onChangeText, onSelectStop }) {
  const [suggestions, setSuggestions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const selectedRef = useRef(null);

  useEffect(() => {
    if (value === selectedRef.current) return;
    if (value.trim().length < 3) {
      return;
    }

    let ignore = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `${API_URL}/api/stops/search?q=${encodeURIComponent(value.trim())}`
        );
        if (!ignore && res.ok) {
          const data = await res.json();
          setSuggestions(Array.isArray(data) ? data : []);
        }
      } catch {
        if (!ignore) setSuggestions([]);
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }, 300);

    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [value]);

  const handleSelect = (stop) => {
    selectedRef.current = stop.stop_name;
    onChangeText(stop.stop_name);
    onSelectStop(stop);
    setSuggestions([]);
    setIsLoading(false);
  };

  return (
    <div className="starting-point-container">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={value}
        placeholder="Enter a stop name (min 3 characters)"
        autoComplete="off"
        onChange={(e) => {
          const nextValue = e.target.value;
          selectedRef.current = null;
          onChangeText(nextValue);
          onSelectStop(null);
          if (nextValue.trim().length < 3) {
            setSuggestions([]);
            setIsLoading(false);
          } else {
            setIsLoading(true);
          }
        }}
      />
      {isLoading && <p className="status-message">Searching...</p>}
      {suggestions.length > 0 && (
        <ul className="suggestions-list">
          {suggestions.map((stop) => (
            <li
              key={stop.stop_id}
              className="suggestion-item"
              onClick={() => handleSelect(stop)}
            >
              {stop.stop_name} ({stop.stop_id})
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function FareTests() {
  const [categories, setCategories] = useState([]);
  const [startText, setStartText] = useState("");
  const [startStop, setStartStop] = useState(null);
  const [destText, setDestText] = useState("");
  const [destStop, setDestStop] = useState(null);
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState(PRESTO);
  const [officialFare, setOfficialFare] = useState("");
  const [savedTests, setSavedTests] = useState([]);
  const [message, setMessage] = useState("");

  async function loadData() {
    try {
      const [catRes, testRes] = await Promise.all([
        fetch(`${API_URL}/api/rider-categories`),
        fetch(`${API_URL}/api/fare-tests`),
      ]);

      if (catRes.ok) {
        const catData = await catRes.json();
        const list = Array.isArray(catData) ? catData : [];
        setCategories(list);
        if (list.length > 0) {
          setCategoryId((prev) => prev || findAdultCategoryId(list) || String(list[0].category_id));
        }
      }

      if (testRes.ok) {
        const testData = await testRes.json();
        setSavedTests(Array.isArray(testData) ? testData : []);
      }
    } catch (err) {
      console.error("Failed to load Fare Tests:", err);
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [catRes, testRes] = await Promise.all([
          fetch(`${API_URL}/api/rider-categories`),
          fetch(`${API_URL}/api/fare-tests`),
        ]);
        if (!active) return;

        if (catRes.ok) {
          const catData = await catRes.json();
          const list = Array.isArray(catData) ? catData : [];
          setCategories(list);
          if (list.length > 0) {
            setCategoryId((prev) => prev || findAdultCategoryId(list) || String(list[0].category_id));
          }
        }

        if (testRes.ok) {
          const testData = await testRes.json();
          setSavedTests(Array.isArray(testData) ? testData : []);
        }
      } catch (err) {
        console.error("Failed to load Fare Tests:", err);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage("");

    if (!startStop || !destStop) {
      setMessage("Select both start and destination stops from the suggestions.");
      return;
    }

    const fareMessage = getOfficialFareMessage(officialFare);
    if (fareMessage) {
      setMessage(fareMessage);
      return;
    }

    // Fallback values: Adult when no category is chosen, PRESTO when no payment method is chosen.
    const chosenCategoryId = categoryId || findAdultCategoryId(categories);
    const chosenPaymentMethod = paymentMethod === "" ? PRESTO : paymentMethod;

    try {
      const res = await fetch(`${API_URL}/api/fare-tests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin_stop_id: startStop.stop_id,
          destination_stop_id: destStop.stop_id,
          category_id: Number(chosenCategoryId),
          payment_method: Number(chosenPaymentMethod),
          official_fare: Number(officialFare.trim().replace("$", "")),
        }),
      });

      if (!res.ok) {
        setMessage("Failed to save test trip.");
        return;
      }

      setStartText("");
      setStartStop(null);
      setDestText("");
      setDestStop(null);
      setOfficialFare("");
      setMessage("Test trip saved.");
      await loadData();
    } catch {
      setMessage("Failed to save test trip.");
    }
  }

  return (
    <main>
      <h1>Fare Tests</h1>

      <form onSubmit={handleSubmit}>
        <StopSuggestionInput
          id="fare-test-start"
          label="Start"
          value={startText}
          onChangeText={setStartText}
          onSelectStop={setStartStop}
        />

        <StopSuggestionInput
          id="fare-test-destination"
          label="Destination"
          value={destText}
          onChangeText={setDestText}
          onSelectStop={setDestStop}
        />

        <div>
          <label htmlFor="fare-test-category">Rider Category</label>
          <select
            id="fare-test-category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            required
          >
            {categories.map((cat) => (
              <option key={cat.category_id} value={cat.category_id}>
                {cat.category_name || cat.name || `Category ${cat.category_id}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="fare-test-payment">Payment Method</label>
          <select
            id="fare-test-payment"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
          >
            <option value="0">Cash</option>
            <option value="1">PRESTO</option>
          </select>
        </div>

        <div>
          <label htmlFor="fare-test-official-fare">Official Fare</label>
          <input
            id="fare-test-official-fare"
            type="text"
            inputMode="decimal"
            value={officialFare}
            onChange={(e) => setOfficialFare(e.target.value)}
            aria-invalid={message === "Enter the official fare" || message === "Enter a fare in dollars and cents"}
          />
        </div>

        <button type="submit" disabled={!categoryId}>Save</button>
      </form>

      {message && <p role="status">{message}</p>}

      <section>
        <h2>Saved Test Trips</h2>
        {savedTests.length === 0 ? (
          <p>No saved test trips yet.</p>
        ) : (
          <ul>
            {savedTests.map((test) => (
              <li key={test.test_id}>
                <strong>Start:</strong> {test.origin_stop_name || test.origin_stop_id} |{" "}
                <strong>Destination:</strong> {test.destination_stop_name || test.destination_stop_id} |{" "}
                <strong>Category:</strong> {test.category_name || test.category_id} |{" "}
                <strong>Payment:</strong> {Number(test.payment_method) === 1 ? "PRESTO" : "Cash"} |{" "}
                <strong>Official Fare:</strong> ${Number(test.official_fare).toFixed(2)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}