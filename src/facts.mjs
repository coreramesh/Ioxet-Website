// Every fact the site states lives here, so it can be checked in one place.
// The facts themselves are in content/site.json, which the admin (admin.ioxet.com > Site content)
// edits and publishes. A value of null shows as a marked placeholder in previews; the production
// build refuses to run while a required one is missing (see scripts/build.mjs).
//
// Sources, for the record: contact details from the live ioxet.com contact page and footer
// (15 Dec 2026); Amigaa wording from the amigaa.com build; Amigaa price confirmed by Ramesh
// (15 Dec 2026); OneERP links from oneerpx.com; team from the old site's team list.
import { readFileSync } from 'node:fs'

const content = JSON.parse(readFileSync(new URL('../content/site.json', import.meta.url), 'utf8'))

export const facts = {
  siteUrl: 'https://www.ioxet.com',
  company: 'IOXET Labs Pvt. Ltd.',
  ...content,
}
