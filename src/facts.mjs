// Every fact the site states lives here, so it can be checked in one place.
// A value of null shows as a marked placeholder in previews, and the production
// build refuses to run while any placeholder is left (see scripts/build.mjs).
// Fill these in with real, checkable facts only.

export const facts = {
  siteUrl: 'https://www.ioxet.com',
  company: 'IOXET Labs Pvt. Ltd.',
  founded: '2025',
  city: 'Lalitpur, Nepal', // office is in Hattiban, Lalitpur (live contact page, 15 Dec 2026)
  teamSize: '13+', // live About page says "13+ Team Members"; confirm before publishing

  // Contact (from the live ioxet.com contact page and footer, 15 Dec 2026)
  email: 'hello@ioxet.com',
  phone: '+977-9851161116',
  address: 'Hattiban, Lalitpur-15',
  hours: 'Sunday to Friday, 9 AM to 6 PM',
  linkedin: 'https://www.linkedin.com/company/ioxet/',
  facebook: 'https://www.facebook.com/ioxet',
  x: 'https://x.com/ioxetlabs',

  // Amigaa
  amigaaOneLiner: null, // one sentence: what Amigaa is, in your words
  amigaaAudience: null, // who it is for, e.g. "banks and cooperatives", "distributors", "SMEs"
  amigaaIntegrations: null, // systems it connects to today, e.g. "OneERP, Gmail, Excel"
  amigaaLanguages: null, // e.g. "English and Nepali"
  amigaaDataHosting: null, // where customer data is stored and processed
  amigaaPricing: null, // e.g. "From NPR X per month"
  amigaaTrial: null, // e.g. "14-day free trial" or "Free pilot for the first month"
  amigaaAppUrl: null, // address where people sign in or try Amigaa, if any

  // OneERP (from oneerpx.com, checked 15 Dec 2026)
  oneErpUrl: 'https://www.oneerpx.com',
  oneErpStartUrl: 'https://oneerpx.com/register', // "Start for free" on oneerpx.com
  oneErpLoginUrl: 'https://oneerpx.com/login',
  oneErpPricing: null, // oneerpx.com/pricing showed no plans when checked; e.g. "From NPR X per user per month"
  oneErpFreePlan: null, // what "Start for free" gives, e.g. "Free for up to 3 users" or "14-day free trial"

  // Use cases replace the old "Early Adopters" and testimonials.
  // Each needs: who (or "A distributor in Lalitpur" if they'd rather stay unnamed),
  // what was automated, and the result in a number you can stand behind.
  useCases: [
    { product: 'Amigaa', who: null, automated: null, result: null },
    { product: 'OneERP', who: null, automated: null, result: null },
    { product: 'Amigaa', who: null, automated: null, result: null },
  ],

  // About page
  team: null, // [{ name, role }] for the people to show, or leave null to hide the team block
}
