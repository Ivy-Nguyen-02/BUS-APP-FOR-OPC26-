/** For stops and routes: they change only with an import, and a new deployment empties the edge cache. */
export const BUS_DATA_CACHE = { 'Cache-Control': 'public, max-age=300, s-maxage=3600' }
