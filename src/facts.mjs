// Every fact the site states lives here, so it can be checked in one place.
// A value of null shows as a marked placeholder in previews, and the production
// build refuses to run while any placeholder is left (see scripts/build.mjs).
// Fill these in with real, checkable facts only.

export const facts = {
  siteUrl: 'https://www.ioxet.com',
  company: 'IOXET Labs Pvt. Ltd.',
  founded: '2025',
  city: 'Lalitpur, Nepal', // office is in Hattiban, Lalitpur (live contact page, 15 Dec 2026)
  teamSize: '13+', // confirmed by Ramesh, 15 Dec 2026

  // Contact (from the live ioxet.com contact page and footer, 15 Dec 2026)
  email: 'hello@ioxet.com',
  phone: '+977-9851161116',
  address: 'Hattiban, Lalitpur-15',
  hours: 'Sunday to Friday, 9 AM to 6 PM',
  linkedin: 'https://www.linkedin.com/company/ioxet/',
  facebook: 'https://www.facebook.com/ioxet',
  x: 'https://x.com/ioxetlabs',

  // Amigaa (wording from the amigaa.com build on the server, read by Ramesh 15 Dec 2026)
  amigaaUrl: 'https://www.amigaa.com',
  amigaaOneLiner: 'Build AI chatbots for your business without writing code.',
  amigaaAudience: 'Businesses, big or small',
  amigaaIntegrations: 'Your website (one script tag), WhatsApp, Messenger and Instagram; Google, Outlook and Zoho mailboxes for the email agent; your own systems through an API endpoint for leads',
  amigaaLanguages: null, // e.g. "English and Nepali"
  amigaaDataHosting: null, // where customer data is stored and processed
  amigaaPricing: null, // amigaa.com has subscription plans, top-up credits and custom Enterprise pricing, but no figures were found; e.g. "From NPR X per month"
  amigaaMonthlyPrice: null, // NPR per month, a number, used as the Amigaa cost in the savings calculator. The old live calculator used 10000; confirm with Ramesh before filling.
  amigaaTrial: null, // e.g. "14-day free trial", if there is one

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
  // From the live site's team API (api.ioxet.com/api/team/), read by Ramesh on the server 15 Dec 2026.
  // "Mr." dropped from names and bios for consistency; repeated links removed.
  team: [
    {
      name: 'Suresh Bhandari',
      position: 'Founder and CEO',
      bio: "Suresh Bhandari brings over 25 years of experience across ICT, business consulting, and alternative energy sectors. He has advised and operated businesses across multiple industries, with strong expertise in financial management, accounting, and enterprise structuring.",
      links: ['https://www.linkedin.com/in/sureshbhandari/', 'https://x.com/sureshbhandari2'],
      photo: 'suresh.webp',
    },
    {
      name: 'Divyendu Bhatt',
      position: 'Chief Architect and CTO',
      bio: "Divyendu Bhatt is a globally seasoned cybersecurity executive with over 25 years of experience securing large-scale enterprise and financial systems. His career includes senior leadership roles at world leaders like BCG, JP Morgan Chase, PayTM Money, and Hewlett Packard Enterprise.",
      links: ['https://www.linkedin.com/in/d-bhatt12/'],
      photo: 'divyendu.webp',
    },
    {
      name: 'Abiral Bhandari',
      position: 'Co-Founder & Engineer',
      bio: "Abiral Bhandari brings a strong background in system analysis, architecture planning, and project execution, complemented by early experience in robotics. He specializes in translating business and security requirements into scalable technical architectures and delivery plans.",
      links: ['https://www.linkedin.com/in/abiralbhandari/'],
      photo: 'abiral.webp',
    },
    {
      name: 'Tejash Raj Katuwal',
      position: 'Co-Founder & Engineer',
      bio: "Tejash Raj Katuwal is an AI engineer focused on building practical, production-ready intelligence systems. He has developed multiple AI-driven products and proof-of-concepts, with hands-on experience in applying machine learning models to real-world use cases.",
      links: ['https://www.linkedin.com/in/tejash-katuwal/'],
      photo: 'tejash.webp',
    },
    {
      name: 'Nibesh Suwal',
      position: 'Co-Founder & Engineer',
      bio: "Nibesh Suwal is a backend-focused architecture engineer with deep involvement in designing secure, scalable system infrastructures. He combines architectural planning with hands-on backend development, ensuring design decisions are grounded in execution reality.",
      links: ['https://www.linkedin.com/in/nibesh-suwal/'],
      photo: 'nibesh.webp',
    },
    {
      name: 'Ritesh Raj Pandit',
      position: 'Co-Founder & Engineer',
      bio: "Ritesh Raj Pandit leads product experience and interface design, bridging business logic with user-centered engineering by translating complex security workflows into intuitive, functional, and visually refined interfaces. He also plays a key role in defining business flows and product logic that guide engineering teams.",
      links: ['https://www.linkedin.com/in/riteshrajpandit/'],
      photo: 'ritesh.webp',
    },
  ],
}
