import { useEffect, useRef, useState } from 'react';
import './StartingPointInput.css';
import {
  PRESTO,
  getOfficialFareMessage,
  findAdultCategoryId,
} from './fareTestForm.js';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

// Stop name input with suggestions, used for the From and To fields of a test trip.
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
          `${API_URL}/api/stops/search?q=${encodeURIComponent(value.trim())}`,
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

// The result text for a test trip: Pass, Fail with the difference, or not run yet.
function formatTestResult(test) {
  const hasCalculatedFare =
    test.calculated_fare !== null &&
    test.calculated_fare !== undefined &&
    test.calculated_fare !== '' &&
    Number.isFinite(Number(test.calculated_fare));
  const hasOfficialFare =
    test.official_fare !== null &&
    test.official_fare !== undefined &&
    test.official_fare !== '' &&
    Number.isFinite(Number(test.official_fare));

  if (!hasCalculatedFare || !hasOfficialFare) {
    return test.result ?? '';
  }

  const calcCents = Math.round(Number(test.calculated_fare) * 100);
  const officialCents = Math.round(Number(test.official_fare) * 100);
  const calcFormatted = `$${(calcCents / 100).toFixed(2)}`;
  const officialFormatted = `$${(officialCents / 100).toFixed(2)}`;

  if (
    test.result === 'Pass' ||
    (test.result !== 'Fail' && calcCents === officialCents)
  ) {
    return 'Pass';
  }

  if (test.result === 'Fail' || calcCents !== officialCents) {
    const diffFormatted = `$${(Math.abs(calcCents - officialCents) / 100).toFixed(2)}`;
    return `Fail (FairFare: ${calcFormatted}, Official: ${officialFormatted}, Diff: ${diffFormatted})`;
  }

  return test.result ?? '';
}

// Fare Tests screen: enter test trips, run them and see Pass or Fail.
export default function FareTests() {
  const [categories, setCategories] = useState([]);
  const [startText, setStartText] = useState('');
  const [startStop, setStartStop] = useState(null);
  const [destText, setDestText] = useState('');
  const [destStop, setDestStop] = useState(null);
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(PRESTO);
  const [officialFare, setOfficialFare] = useState('');
  const [savedTests, setSavedTests] = useState([]);
  const [runningId, setRunningId] = useState(null);
  const [message, setMessage] = useState('');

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
          setCategoryId(
            (prev) =>
              prev || findAdultCategoryId(list) || String(list[0].category_id),
          );
        }
      }

      if (testRes.ok) {
        const testData = await testRes.json();
        setSavedTests(Array.isArray(testData) ? testData : []);
      }
    } catch (err) {
      console.error('Failed to load Fare Tests:', err);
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
            setCategoryId(
              (prev) =>
                prev ||
                findAdultCategoryId(list) ||
                String(list[0].category_id),
            );
          }
        }

        if (testRes.ok) {
          const testData = await testRes.json();
          setSavedTests(Array.isArray(testData) ? testData : []);
        }
      } catch (err) {
        console.error('Failed to load Fare Tests:', err);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage('');

    if (!startStop || !destStop) {
      setMessage('Select both From and To stops from the suggestions.');
      return;
    }

    // Official fare messages (task #111).
    const fareMessage = getOfficialFareMessage(officialFare);
    if (fareMessage) {
      setMessage(fareMessage);
      return;
    }

    // Fallback values: Adult when no category is chosen, PRESTO when no payment method is chosen.
    const chosenCategoryId = categoryId || findAdultCategoryId(categories);
    const chosenPaymentMethod = paymentMethod === '' ? PRESTO : paymentMethod;

    try {
      const res = await fetch(`${API_URL}/api/fare-tests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin_stop_id: startStop.stop_id,
          destination_stop_id: destStop.stop_id,
          category_id: Number(chosenCategoryId),
          payment_method: Number(chosenPaymentMethod),
          official_fare: Number(officialFare.trim().replace('$', '')),
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setMessage(errData.error || 'Failed to save test trip.');
        return;
      }

      setStartText('');
      setStartStop(null);
      setDestText('');
      setDestStop(null);
      setOfficialFare('');
      setMessage('Test trip saved.');
      await loadData();
    } catch {
      setMessage('Failed to save test trip.');
    }
  }

  async function runTests(id) {
    setRunningId(id ?? 'all');
    setMessage('');
    try {
      const url = id
        ? `${API_URL}/api/fare-tests/${id}/run`
        : `${API_URL}/api/fare-tests/run-all`;
      const res = await fetch(url, { method: 'POST' });
      if (!res.ok) throw new Error('run failed');
      await loadData();
    } catch {
      setMessage('Could not run the fare test.');
    } finally {
      setRunningId(null);
    }
  }

  return (
    <main>
      <h1>Fare accuracy tests</h1>

      <form
        onSubmit={handleSubmit}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          gap: '12px',
          border: '1px solid #ccc',
          padding: '12px',
          borderRadius: '6px',
        }}
      >
        <StopSuggestionInput
          id="fare-test-from"
          label="From"
          value={startText}
          onChangeText={setStartText}
          onSelectStop={setStartStop}
        />

        <StopSuggestionInput
          id="fare-test-to"
          label="To"
          value={destText}
          onChangeText={setDestText}
          onSelectStop={setDestStop}
        />

        <div>
          <label htmlFor="fare-test-category">Category</label>
          <select
            id="fare-test-category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            {categories.map((cat) => (
              <option key={cat.category_id} value={cat.category_id}>
                {cat.category_name || cat.name || `Category ${cat.category_id}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="fare-test-payment">Payment</label>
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
          <label htmlFor="fare-test-official-fare">Official fare</label>
          <input
            id="fare-test-official-fare"
            type="text"
            inputMode="decimal"
            value={officialFare}
            onChange={(e) => setOfficialFare(e.target.value)}
            aria-invalid={
              message === 'Enter the official fare' ||
              message === 'Enter a fare in dollars and cents'
            }
          />
        </div>

        <button type="submit" disabled={!categoryId}>
          Add test trip
        </button>
      </form>

      {message && <p role="status">{message}</p>}

      <section>
        <h2>Saved Test Trips</h2>
        {savedTests.length > 0 && (
          <button
            type="button"
            onClick={() => runTests()}
            disabled={runningId !== null}
          >
            {runningId === 'all' ? 'Running tests...' : 'Run all tests'}
          </button>
        )}
        {savedTests.length === 0 ? (
          <p>No saved test trips yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Test trip</th>
                <th>FairFare</th>
                <th>Official</th>
                <th>Result</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {savedTests.map((test) => {
                const fromLabel = test.origin_stop_name || test.origin_stop_id;
                const toLabel =
                  test.destination_stop_name || test.destination_stop_id;
                const categoryLabel = test.category_name || test.category_id;
                const paymentLabel =
                  Number(test.payment_method) === 1 ? 'PRESTO' : 'Cash';
                const tripSummary = `${fromLabel} -> ${toLabel} (${categoryLabel}, ${paymentLabel})`;
                const officialValue =
                  test.official_fare === null ||
                  test.official_fare === undefined ||
                  test.official_fare === ''
                    ? ''
                    : `$${Number(test.official_fare).toFixed(2)}`;
                const fairFareValue =
                  test.calculated_fare === null ||
                  test.calculated_fare === undefined
                    ? ''
                    : `$${Number(test.calculated_fare).toFixed(2)}`;
                const resultValue = formatTestResult(test);

                return (
                  <tr key={test.test_id}>
                    <td>{tripSummary}</td>
                    <td>{fairFareValue}</td>
                    <td>{officialValue}</td>
                    <td>{resultValue}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => runTests(test.test_id)}
                        disabled={runningId !== null}
                        aria-label={`Run test ${tripSummary}`}
                      >
                        {runningId === test.test_id ? 'Running...' : 'Run'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
