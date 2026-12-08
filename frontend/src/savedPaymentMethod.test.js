import { describe, it, expect, beforeEach } from 'vitest'
import {
  getSavedPaymentMethod,
  savePaymentMethod,
  PAYMENT_METHODS,
  DEFAULT_PAYMENT_METHOD,
} from './riderProfile.js'

// Unit tests for Select Payment Method: the payment method saved in the browser.

beforeEach(() => {
  localStorage.clear()
})

describe('saved payment method', () => {
  it('lists PRESTO tap, debit/credit tap and cash', () => {
    expect(PAYMENT_METHODS.map((method) => method.value)).toEqual(['presto', 'debit', 'cash'])
  })

  it('is PRESTO tap when nothing is saved', () => {
    expect(getSavedPaymentMethod()).toBe('presto')
    expect(DEFAULT_PAYMENT_METHOD).toBe('presto')
  })

  it('returns the method that was saved', () => {
    expect(savePaymentMethod('cash')).toBe(true)
    expect(getSavedPaymentMethod()).toBe('cash')
  })

  it('does not save an unknown method', () => {
    expect(savePaymentMethod('bitcoin')).toBe(false)
    expect(getSavedPaymentMethod()).toBe('presto')
  })

  it('falls back to PRESTO tap if the stored value is not a known method', () => {
    localStorage.setItem('fairfare.paymentMethod', 'token')
    expect(getSavedPaymentMethod()).toBe('presto')
  })
})
