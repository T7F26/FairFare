// Fare Breakdown screen (See Fare per Agency story, task #79).
// Shows the fare each agency charges on the chosen route, then the total.
// Each agency's fare comes from task #82 as route.fare_breakdown,
// a list like [{ type: 'agency', agency_id: 'ttc', amount: 3.30 }, { type: 'discount', description: '...', amount: -3.30 }].
import './FareBreakdown.css'

const AGENCY_NAMES = {
  ttc: 'TTC',
  gotransit: 'GO Transit',
  miway: 'MiWay',
  yrt: 'YRT',
  brampton_transit: 'Brampton Transit',
  durham_region_transit: 'Durham Region Transit',
}

function agencyName(agencyId) {
  if (!agencyId) return 'Unknown agency'
  return AGENCY_NAMES[String(agencyId).toLowerCase()] || agencyId
}

function formatFare(fare) {
  if (fare === null || fare === undefined || fare === '') {
    return 'Fare not available'
  }
  // Handle negative amounts for discounts properly
  const num = Number(fare);
  if (num < 0) {
    return `-$${Math.abs(num).toFixed(2)}`;
  }
  return `$${num.toFixed(2)}`
}

export default function FareBreakdown({ route, onBack }) {
  if (!route) return null

  const breakdown = Array.isArray(route.fare_breakdown) ? route.fare_breakdown : []
  const routeName = route.route_2
    ? `${route.route_1} then ${route.route_2}`
    : route.route_1 || 'Transit Route'

  return (
    <section className="fare-breakdown">
      <p className="fare-breakdown-trip">
        <strong>Your trip:</strong> {route.start_stop_name || 'Unknown'} →{' '}
        {route.end_stop_name || 'Unknown'}
      </p>

      <h2>
        Fare breakdown - {routeName}
      </h2>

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
              )
            }
            
            if (line.type === 'discount') {
              return (
                <tr key={`discount-${index}`} className="fare-breakdown-discount">
                  <th scope="row">{line.description || 'Discount'}</th>
                  <td>{formatFare(line.amount)}</td>
                </tr>
              )
            }
            
            return null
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
  )
}