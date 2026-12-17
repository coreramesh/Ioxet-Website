// Team members: role (Leader or General) and station (which office they work from).
// The admin and the site's build both read members through these helpers.
import { mainLocation, placeOf } from './company.mjs'
import { SOCIALS } from './socials.mjs'

export const ROLES = { leader: 'Leader', general: 'General' }

// Members saved before roles existed were all on the leadership list, so they stay leaders.
export const roleOf = (m) => (m && m.role === 'general' ? 'general' : 'leader')

// The office a member works from. No station, or one whose office was removed since, means the
// main location, so a member added before more offices existed follows the main one.
export const stationOf = (c, m) => (c.locations || []).find((l) => l.id === m?.station) || mainLocation(c)

// "Lalitpur, Nepal" for the member's office, or '' when the company has no location yet.
export const stationPlace = (c, m) => {
  const l = stationOf(c, m)
  return l ? placeOf(l) : ''
}

// The platform a profile link belongs to, from its host, so the site can show its icon.
export function linkPlatform(url) {
  let host
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
  return SOCIALS.find((s) => s.hosts.some((h) => host === h || host.endsWith('.' + h))) || null
}

// Leaders first, then everyone else, each in the order the admin set.
export const teamGroups = (team) => ({
  leaders: (team || []).filter((m) => roleOf(m) === 'leader'),
  general: (team || []).filter((m) => roleOf(m) === 'general'),
})
