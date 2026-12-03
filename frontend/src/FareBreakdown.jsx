// Fare Breakdown screen (See Fare per Agency story, task #79).
// Shows the fare each agency charges on the chosen route, then the total.
// Each agency's fare comes from task #82 as route.agency_fares,
// a list like [{ agency_id: 'ttc', fare: 3.30 }, { agency_id: 'gotransit', fare: 5.15 }].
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
  return `$${Number(fare).toFixed(2)}`
}

// One row per agency on the route, in the order the route uses them.
function getAgencyRows(route) {
  const agencyIds = [route.agency_1, route.agency_2].filter(Boolean)
  const uniqueIds = [...new Set(agencyIds.map((id) => String(id).toLowerCase()))]
  const agencyFares = Array.isArray(route.agency_fares) ? route.agency_fares : []

  return uniqueIds.map((agencyId) => {
    const match = agencyFares.find(
      (item) => String(item.agency_id || '').toLowerCase() === agencyId
    )
    return { agencyId, fare: match ? match.fare : null }
  })
}

export default function FareBreakdown({ route, onBack }) {
  if (!route) return null

  const rows = getAgencyRows(route)
  const agencyList = rows.map((row) => agencyName(row.agencyId)).join(' + ')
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
        {agencyList && ` (${agencyList})`}
      </h2>

      <table className="fare-breakdown-table">
        <tbody>
          {rows.map((row) => (
            <tr key={row.agencyId}>
              <th scope="row">{agencyName(row.agencyId)} fare</th>
              <td>{formatFare(row.fare)}</td>
            </tr>
          ))}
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
