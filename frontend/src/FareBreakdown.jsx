// Fare Breakdown screen (See Fare per Agency story, task #79; See Transfer Cost story, task #84; See Discount Amount story, task #89).
// Shows the fare each agency charges on the chosen route, transfer lines, discounts, and the total.
// Each agency's fare comes from task #82 as route.fare_breakdown,
// A list like [{ type: 'agency', agency_id: 'ttc', amount: 3.30 }, { type: 'discount', description: '...', amount: -3.30 }].
import './FareBreakdown.css';

const AGENCY_NAMES = {
  ttc: 'TTC',
  gotransit: 'GO Transit',
  miway: 'MiWay',
  yrt: 'YRT',
  brampton_transit: 'Brampton Transit',
  durham_region_transit: 'Durham Region Transit',
};

// The full agency name for an agency ID.
function agencyName(agencyId) {
  if (!agencyId) return 'Unknown agency';
  return AGENCY_NAMES[String(agencyId).toLowerCase()] || agencyId;
}

// Formats a fare as dollars, with a minus sign for discounts.
function formatFare(fare) {
  if (fare === null || fare === undefined || fare === '') {
    return 'Fare not available';
  }
  // Handle negative amounts for discounts properly
  const num = Number(fare);
  if (Number.isNaN(num)) {
    return 'Fare not available';
  }
  if (num < 0) {
    return `-$${Math.abs(num).toFixed(2)}`;
  }
  return `$${num.toFixed(2)}`;
}

// The value shown on a transfer line: "Free under One Fare" or the price.
function formatTransferValue(line) {
  if (line.free === true || Number(line.amount) === 0) {
    return 'Free under One Fare';
  }
  return formatFare(line.amount);
}

// The label shown on a transfer line.
function transferLabel(line) {
  if (line.label) return line.label;
  if (line.description) return line.description;
  if (line.from_agency && line.to_agency) {
    return `Transfer (${agencyName(line.from_agency)} → ${agencyName(line.to_agency)})`;
  }
  return 'Transfer';
}

// True for discount lines that are not shown (empty or adult discounts).
function isHiddenDiscount(line) {
  if (!line) return true;
  const category = String(line.category || line.rider_category || '')
    .trim()
    .toLowerCase();
  if (category === 'adult') return true;
  if (/^adult\b/i.test(String(line.description || '').trim())) return true;
  const amount = Number(line.amount);
  return !Number.isFinite(amount) || amount === 0;
}

// Fare breakdown screen: one line per agency, transfer and discount, and the total.
export default function FareBreakdown({ route, onBack }) {
  if (!route) return null;

  const breakdown = Array.isArray(route.fare_breakdown)
    ? route.fare_breakdown
    : [];
  const routeName = route.route_2
    ? `${route.route_1} then ${route.route_2}`
    : route.route_1 || 'Transit Route';

  return (
    <section className="fare-breakdown">
      <p className="fare-breakdown-trip">
        <strong>Your trip:</strong> {route.start_stop_name || 'Unknown'} →{' '}
        {route.end_stop_name || 'Unknown'}
      </p>

      <h2>Fare breakdown - {routeName}</h2>

      <table className="fare-breakdown-table">
        <tbody>
          {breakdown.length === 0 && (
            <tr>
              <th scope="row">Fare data</th>
              <td>Not available</td>
            </tr>
          )}

          {breakdown.map((line, index) => {
            if (line.type === 'agency') {
              return (
                <tr key={`agency-${line.agency_id}-${index}`}>
                  <th scope="row">{agencyName(line.agency_id)} fare</th>
                  <td>{formatFare(line.amount)}</td>
                </tr>
              );
            }

            if (line.type === 'transfer') {
              return (
                <tr
                  key={`transfer-${index}`}
                  className="fare-breakdown-transfer"
                >
                  <th scope="row">{transferLabel(line)}</th>
                  <td>{formatTransferValue(line)}</td>
                </tr>
              );
            }

            if (line.type === 'discount') {
              if (isHiddenDiscount(line)) return null;
              return (
                <tr
                  key={`discount-${index}`}
                  className="fare-breakdown-discount"
                >
                  <th scope="row">{line.description || 'Discount'}</th>
                  <td>{formatFare(line.amount)}</td>
                </tr>
              );
            }

            return null;
          })}

          <tr className="fare-breakdown-total">
            <th scope="row">Total</th>
            <td>{formatFare(route.total_fare)}</td>
          </tr>
        </tbody>
      </table>

      {onBack && (
        <button type="button" className="fare-breakdown-back" onClick={onBack}>
          ← Back to Route Results
        </button>
      )}
    </section>
  );
}
