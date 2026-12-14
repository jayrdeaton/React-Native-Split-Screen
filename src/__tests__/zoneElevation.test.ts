import { Platform } from 'react-native'

import { elevationStyle, rowElevationStyle } from '../zoneElevation'

describe('zone elevation', () => {
  it('raises a zone with something open, a numbered one by its number, and leaves the rest alone', () => {
    expect(elevationStyle(undefined)).toBeUndefined()
    expect(elevationStyle(false)).toBeUndefined()
    expect(elevationStyle(0)).toBeUndefined()
    expect(elevationStyle(true)).toEqual({ zIndex: 100 })
    expect(elevationStyle(1)).toEqual({ zIndex: 101 })
    expect(elevationStyle(3)).toEqual({ zIndex: 103 })
  })

  it('raises a row of zones natively as its highest, and on the web makes it no layer', () => {
    expect(rowElevationStyle([undefined, false])).toBeUndefined()
    expect(rowElevationStyle([2, true])).toEqual({ zIndex: 102 })
    const platform = Platform as { OS: string }
    platform.OS = 'web'
    try {
      expect(rowElevationStyle([undefined, 2])).toEqual({ zIndex: 'auto' })
      expect(rowElevationStyle([])).toEqual({ zIndex: 'auto' })
    } finally {
      platform.OS = 'ios'
    }
  })
})
