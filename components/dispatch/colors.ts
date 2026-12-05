// Kept apart from dispatch-map.tsx so importing colours does not pull Leaflet into SSR.
export const ROUTE_COLORS: Record<string, string> = { '8': '#1d4ed8', '50': '#7c3aed', '52': '#ea580c' }
export const LOAD_COLORS = { seats: '#16a34a', standing: '#d97706', full: '#dc2626', lost: '#6b7280' } as const
export const WAIT_COLORS = { low: '#16a34a', medium: '#d97706', high: '#dc2626' } as const
