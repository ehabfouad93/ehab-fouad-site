// Starting content. The admin panel saves edits to the database;
// these values are used only the first time the site starts.
module.exports = {
  available: true,
  name: 'Ehab Fouad',
  rotating: ['campaigns that convert.', 'brands people trust.', 'reports that decide.', 'growth you can measure.'],
  intro: 'Marketing Manager at Reportage Egypt and marketing consultant. 13+ years growing real estate, e-commerce and service brands across Egypt, KSA and the UAE.',
  marquee: ['Meta Ads', 'Google Ads', 'Real Estate Marketing', 'Brand Strategy', 'TikTok', 'SEO', 'Events & BTL', 'Analytics'],
  aboutHeading: 'Strategy first. Numbers always. Creative that stops the scroll.',
  aboutText1: "I'm Ehab Fouad, a results-driven marketer based in Cairo. Today I lead marketing at Reportage Egypt, and I've run my own consulting practice since 2012.",
  aboutText2: 'Before that I headed digital marketing at Amer Group and Newjersey Developments. I plan campaigns across web, SEO and social, manage budgets, agencies and production, and run events, exhibitions and outdoor campaigns.',
  stats: [
    { value: '13+', label: 'years in marketing' },
    { value: '3', label: 'markets: Egypt, KSA, UAE' },
    { value: 'DBA', label: 'in progress, after an MBA' }
  ],
  services: [
    { title: 'Performance media', text: 'Meta, Google, TikTok, Snapchat and YouTube campaigns built for leads and sales.' },
    { title: 'Marketing strategy', text: 'Audience, positioning and channel plans that turn goals into a clear roadmap.' },
    { title: 'Events & production', text: 'Exhibitions, booths, outdoor and BTL activations, planned, contracted and delivered.' },
    { title: 'Brand & team training', text: 'Branding, content and PR, plus consulting and training for in-house marketing teams.' }
  ],
  experienceHeading: '13 years, one direction: growth',
  experience: [
    { when: 'Now', role: 'Marketing Manager', company: 'Reportage Egypt', current: true },
    { when: '2012 – Now', role: 'Marketing Consultant', company: 'Freelance · Egypt, KSA, UAE', current: true },
    { when: '2025', role: 'Head of Digital Marketing', company: 'Amer Group', current: false },
    { when: '2023 – 2025', role: 'Digital Marketing Manager', company: 'Newjersey Developments', current: false },
    { when: '2022 – 2023', role: 'Executive Marketing Manager', company: 'CGD Development', current: false },
    { when: '2021 – 2022', role: 'Senior Marketing Specialist', company: 'Jadeer Group', current: false },
    { when: '2020 – 2021', role: 'Senior Marketing Specialist', company: 'Alalmia Resorts', current: false },
    { when: '2017 – 2018', role: 'Digital Marketing Specialist', company: 'Roqi Real Estate', current: false },
    { when: '2013 – 2018', role: 'Marketing Specialist', company: 'Alhalawani Group', current: false }
  ],
  education: ['B.Com, Business Administration · Ain Shams University', 'MBA · Ain Shams University', 'DBA · in progress'],
  brandsIntro: "Real estate developers and resorts I've grown, in-house and as a consultant.",
  brands: [
    { id: 'reportage', name: 'Reportage Egypt', src: '/brands/reportage.png', show: true },
    { id: 'amer', name: 'Amer Group', src: '/brands/amer.png', show: true },
    { id: 'njd', name: 'Newjersey Developments', src: '/brands/njd.png', show: true },
    { id: 'jamila', name: 'Jamila', src: '/brands/jamila.png', show: true },
    { id: 'jadeer', name: 'Jadeer Real Estate', src: '/brands/jadeer.png', show: true },
    { id: 'jura', name: 'Jura', src: '/brands/jura.png', show: true },
    { id: 'rgd', name: 'RGD Developments', src: '/brands/rgd.png', show: true },
    { id: 'halawany', name: 'Al Halawany Development', src: '/brands/halawany.png', show: true }
  ],
  contactHeading: "Have a project? Let's make it grow.",
  contactText: 'Tell me about your brand, project or campaign. I reply within one working day, usually faster on WhatsApp.',
  formServices: ['Performance media', 'Marketing strategy', 'Real estate launch', 'Events & production', 'Training'],
  email: 'ehabfoad93@hotmail.com',
  phone: '+20 102 262 7976',
  linkedin: 'https://www.linkedin.com/in/ehab-fouad',
  notifyEmail: 'ehabfoad93@hotmail.com',
  sections: { about: true, services: true, experience: true, work: true, contact: true, form: true }
};
