// Rider Profile screen (Select Rider Category story).
// The rider chooses one category and saves it; searches then use it for every fare.
// Select Payment Method story: the rider also chooses a payment method, and saving
// without one shows "Choose a payment method".
import { useEffect, useState } from 'react'
import {
  getSavedCategoryId,
  saveCategoryId,
  getChosenPaymentMethod,
  savePaymentMethod,
} from './riderProfile.js'
import './RiderProfile.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'

const PAYMENT_OPTIONS = [
  { value: 'presto', label: 'PRESTO tap' },
  { value: 'debit', label: 'Debit/credit tap' },
  { value: 'cash', label: 'Cash' },
]

const paymentLabel = (value) =>
  PAYMENT_OPTIONS.find((option) => option.value === value)?.label || ''

export default function RiderProfile({ onFindTrip }) {
  const [categories, setCategories] = useState([])
  const [selectedId, setSelectedId] = useState(getSavedCategoryId())
  const [savedId, setSavedId] = useState(getSavedCategoryId())
  const [selectedPayment, setSelectedPayment] = useState(getChosenPaymentMethod())
  const [savedPayment, setSavedPayment] = useState(getChosenPaymentMethod())
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let isCurrent = true
    fetch(`${API_URL}/api/rider-categories`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isCurrent || !data) return
        const rows = Array.isArray(data) ? data : data.categories
        if (Array.isArray(rows)) setCategories(rows)
      })
      .catch(() => {
        if (isCurrent) setError('Rider categories could not be loaded. Try again later.')
      })
    return () => {
      isCurrent = false
    }
  }, [])

  const nameOf = (id) =>
    categories.find((cat) => String(cat.category_id) === String(id))?.category_name || ''

  function handleSave(event) {
    event.preventDefault()
    setMessage('')
    if (!selectedId) {
      setError('Choose a rider category')
      return
    }
    if (!selectedPayment) {
      setError('Choose a payment method')
      return
    }
    if (!saveCategoryId(selectedId) || !savePaymentMethod(selectedPayment)) {
      setError('Your rider profile could not be saved in this browser.')
      return
    }
    setError('')
    setSavedId(selectedId)
    setSavedPayment(selectedPayment)
    setMessage('Rider category saved')
  }

  return (
    <section className="rider-profile">
      <h1>Rider Profile</h1>
      <p className="rider-profile-current">
        Rider category: <strong>{nameOf(savedId) || 'Not chosen yet'}</strong>
      </p>
      <p className="rider-profile-current">
        Payment method: <strong>{paymentLabel(savedPayment) || 'Not chosen yet'}</strong>
      </p>

      <form onSubmit={handleSave} noValidate>
        <label htmlFor="profile-category">Rider category</label>
        <select
          id="profile-category"
          value={selectedId}
          onChange={(e) => {
            setSelectedId(e.target.value)
            setError('')
            setMessage('')
          }}
          aria-invalid={error === 'Choose a rider category'}
        >
          <option value="">Choose a category</option>
          {categories.map((cat) => (
            <option key={cat.category_id} value={String(cat.category_id)}>
              {cat.category_name}
            </option>
          ))}
        </select>

        <label htmlFor="profile-payment">Payment method</label>
        <select
          id="profile-payment"
          value={selectedPayment}
          onChange={(e) => {
            setSelectedPayment(e.target.value)
            setError('')
            setMessage('')
          }}
          aria-invalid={error === 'Choose a payment method'}
        >
          <option value="">Select a payment method</option>
          {PAYMENT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {error && (
          <p className="rider-profile-error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="rider-profile-saved" role="status">
            {message}
          </p>
        )}

        <div className="rider-profile-actions">
          <button type="submit">Save</button>
          {onFindTrip && (
            <button type="button" onClick={onFindTrip}>
              Find your trip
            </button>
          )}
        </div>
      </form>
    </section>
  )
}
