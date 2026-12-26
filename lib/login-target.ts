// Where to go after signing in. Only pages of the app the account belongs to, never another site.

const under = (path: string, area: string) => path === area || path.startsWith(`${area}/`) || path.startsWith(`${area}?`)

export const passengerNext = (next: unknown) => (typeof next === 'string' && under(next, '/hanh-khach') ? next : undefined)
export const driverNext = (next: unknown) => (typeof next === 'string' && under(next, '/tai-xe') ? next : undefined)
