// Every fact the site states lives here, so it can be checked in one place.
// The facts themselves are in content/site.json, which the admin (admin.ioxet.com > Site content)
// edits and publishes. A value of null shows as a marked placeholder in previews; the production
// build refuses to run while a required one is missing (see scripts/build.mjs).
//
// Sources, for the record: contact details from the live ioxet.com contact page and footer
// (15 Dec 2026); Amigaa wording, trial and logo from amigaa.com (17 Dec 2026); Amigaa price confirmed by Ramesh
// (15 Dec 2026); OneERP links from oneerpx.com; team from the old site's team list.
import { readFileSync } from 'node:fs'
import { normalize, mainLocation, contactsOf, placeOf } from '../backend/lib/company.mjs'
import { aboutOf } from '../backend/lib/about.mjs'
import { productFacts } from '../backend/lib/offerings.mjs'
import { postsOf } from '../backend/lib/posts.mjs'

// The admin and this build read company and contact details the same way (backend/lib/company.mjs),
// including content written before locations, contacts and social links existed.
// SITE_CONTENT points the build at another content file, to try out sample content locally.
const file = process.env.SITE_CONTENT || new URL('../content/site.json', import.meta.url)
const content = normalize(JSON.parse(readFileSync(file, 'utf8')))
const main = mainLocation(content)
// Live posts (admin.ioxet.com > Posts), newest first. POSTS_CONTENT points at a sample file.
let postsFile = null
try {
  postsFile = JSON.parse(readFileSync(process.env.POSTS_CONTENT || new URL('../content/posts.json', import.meta.url), 'utf8'))
} catch (e) {
  if (e.code !== 'ENOENT') throw e
}
export const posts = postsOf(postsFile)
const generalEmail = (contactsOf(content, { group: 'general', type: 'email' })[0] || contactsOf(content, { type: 'email' })[0] || {}).value

export const facts = {
  siteUrl: 'https://www.ioxet.com',
  ...content,
  // Amigaa and OneERP facts from Products and Services, once that list has been saved in the admin.
  ...productFacts(content),
  // Short names the pages already use, worked out from the main location and the contacts.
  company: main?.legalName || 'IOXET Labs Pvt. Ltd.',
  city: main ? placeOf(main) : null,
  address: main?.address || null,
  email: generalEmail || null,
  // The About page as edited in the admin, or its standard text (backend/lib/about.mjs).
  about: aboutOf(content),
}
