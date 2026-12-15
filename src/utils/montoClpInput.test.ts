import { describe, expect, it } from 'vitest'
import { formatMontoClpInput, parseMontoClpInput } from './montoClpInput'

describe('parseMontoClpInput', () => {
  it('parsea con puntos de miles', () => {
    expect(parseMontoClpInput('1.000.000')).toBe(1_000_000)
  })
  it('parsea solo dígitos', () => {
    expect(parseMontoClpInput('200000')).toBe(200_000)
  })
  it('ignora $ y espacios', () => {
    expect(parseMontoClpInput('$ 1.500.000')).toBe(1_500_000)
  })
  it('vacío → null', () => {
    expect(parseMontoClpInput('')).toBeNull()
    expect(parseMontoClpInput('abc')).toBeNull()
  })
})

describe('formatMontoClpInput', () => {
  it('pone puntos de miles', () => {
    expect(formatMontoClpInput(1_000_000)).toBe('1.000.000')
    expect(formatMontoClpInput(200_000)).toBe('200.000')
  })
  it('0 → 0', () => {
    expect(formatMontoClpInput(0)).toBe('0')
  })
})
