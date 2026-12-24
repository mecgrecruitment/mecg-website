export const STATS = [
  { value: "80+", label: "Members", context: "Active in 2026" },
  { value: "30+", label: "Projects", context: "Since founding" },
  { value: "2023", label: "Founded", context: "First cohort, Winter 2024" },
  { value: "20+", label: "Majors", context: "Open across Michigan" },
];

/** The home page story, one entry per year. Counts are the club's published figures for that year. */
export const STORY_YEARS = [
  { year: "2023", members: "2", majors: "2", projects: "" },
  { year: "2024", members: "50", majors: "10", projects: "8" },
  { year: "2025", members: "70", majors: "15", projects: "22" },
  { year: "2026", members: "80+", majors: "20+", projects: "30+" },
] as const;

export const BOARD: { name: string; role: string; portrait: string; linkedin: string }[] = [
  { name: "Evie Price", role: "President", portrait: "/board/evie-price-2026.webp", linkedin: "https://www.linkedin.com/in/evieprice/" },
  { name: "Will Hernly", role: "VP Internal", portrait: "/board/will-hernly.webp", linkedin: "https://www.linkedin.com/in/william-hernly/" },
  { name: "Donny Cooney", role: "VP External", portrait: "/board/donny-cooney.webp", linkedin: "https://www.linkedin.com/in/donny-cooney/" },
  { name: "Rahil Bhavan", role: "VP Recruitment", portrait: "/board/rahil-bhavan.webp", linkedin: "https://www.linkedin.com/in/rahil-bhavan/" },
  { name: "Raina Vakharia", role: "VP Finance", portrait: "/board/raina-vakharia-2027.webp", linkedin: "https://www.linkedin.com/in/raina-vakharia/" },
  { name: "Ayaan Vaswani", role: "VP Consulting", portrait: "/board/ayaan-vaswani-2026.webp", linkedin: "https://www.linkedin.com/in/ayaanvaswani/" },
  { name: "Giada Garzelloni", role: "VP Consulting", portrait: "/board/giada-garzelloni.webp", linkedin: "https://www.linkedin.com/in/giada-garzelloni/" },
  { name: "Aditya Muli", role: "VP Education", portrait: "/board/aditya-muli-2027.webp", linkedin: "https://www.linkedin.com/in/amuli/" },
  { name: "Owen Silverman", role: "VP Education", portrait: "/board/owen-silverman-2027.webp", linkedin: "https://www.linkedin.com/in/owensilverman/" },
  { name: "Zu Zu Pont Strong", role: "VP Marketing", portrait: "/board/zu-zu-pont-strong-2027.webp", linkedin: "https://www.linkedin.com/in/zu-zu-pont-strong/" },
];

// Profiles from the 2026 public board, used to enrich historical admin directories.
export const BOARD_2026 = [
  { name: "Annie Callam", role: "President", src: "/board/annie-new.jpeg", objectPosition: "center", linkedin: "https://www.linkedin.com/in/ana-callam-413bb5274/" },
  { name: "Nandini Tatiwala", role: "VP External", src: "/board/nandini.jpeg", linkedin: "https://www.linkedin.com/in/nandini-tatiwala/" },
  { name: "Abby Osterhart", role: "VP Internal", src: "/board/abby.jpeg", linkedin: "https://www.linkedin.com/in/abigailosterhart/" },
  { name: "Jandy Arias", role: "VP Recruitment", src: "/board/jandy.jpeg", linkedin: "https://www.linkedin.com/in/jandy-arias/" },
  { name: "Blake Stark", role: "VP Consulting", src: "/board/blake.jpeg", linkedin: "https://www.linkedin.com/in/blakeastark" },
  { name: "Sumedha Katti", role: "VP Consulting", src: "/board/sumedha.jpeg", linkedin: "https://www.linkedin.com/in/sumedha-katti/" },
  { name: "Maya Menon", role: "VP Education", src: "/board/maya.jpeg", linkedin: "https://www.linkedin.com/in/mayamenon28" },
  { name: "Luciano del Carpio", role: "VP Education", src: "/board/luciano.jpeg", linkedin: "https://www.linkedin.com/in/luciano-del-carpio/" },
  { name: "Selena Cooper", role: "VP Finance", src: "/board/selena.jpeg", linkedin: "https://www.linkedin.com/in/selena-cooper/" },
  { name: "Angela Yang", role: "VP Marketing", src: "/board/angela.jpeg", linkedin: "https://www.linkedin.com/in/anngelayang/" },
];

export const PAST_PROJECTS = [
  {
    name: "General Motors",
    logo: "/images/clients/general-motors.svg",
    industry: "Automotive & Mobility",
    description: "General Motors designs, builds, and sells vehicles, automotive parts, and software-enabled services through brands including Chevrolet, Buick, GMC, and Cadillac.",
    website: "https://www.gm.com/company/about-us",
  },
  {
    name: "Legendary Sports Xperiences",
    logo: "/images/clients/legendary-sports-xperiences.png",
    industry: "Youth Sports & Events",
    description: "Legendary Sports Xperiences runs youth flag football leagues, tournaments, clinics, and camps built around organized competition, athlete access, and family experiences.",
    website: "https://www.legendarysportsx.com/",
  },
  {
    name: "Glo Skin Spa",
    logo: "/images/clients/glo-skin-spa.png",
    industry: "Aesthetic Medicine & Skincare",
    description: "Glō Skin Spa is a Midland, Michigan medical spa offering consultations, aesthetic treatments, body treatments, and professional skincare services.",
    website: "https://www.glo-skinspa.com/",
  },
  {
    name: "Koops Automation",
    logo: "/images/clients/koops-automation.jpg",
    industry: "Industrial Automation",
    description: "Koops designs, builds, and integrates custom automation systems for manufacturers, covering mechanical, electrical, controls, and launch engineering.",
    website: "https://koops.com/about-us/",
  },
  {
    name: "Gypsy Spirits",
    logo: "/images/clients/gypsy-spirits.jpg",
    industry: "Food & Beverage",
    description: "Gypsy Spirits is a Michigan distillery producing vodka, gin, rum, whiskey, and canned beverages, with tasting-room locations in Northern Michigan.",
    website: "https://gypsyvodka.com/",
  },
  {
    name: "Here Here Market",
    logo: "/images/clients/here-here-market.jpg",
    industry: "Specialty Food Marketplace",
    description: "Here Here Market is an online specialty-food marketplace that curates pantry products and gift collections from independent makers.",
    website: "https://hereheremarket.com/",
  },
  {
    name: "Red Hawk Golf Club",
    logo: "/images/clients/red-hawk-golf-club.png",
    industry: "Golf & Recreation",
    description: "Red Hawk Golf Club is an Arthur Hills-designed course in East Tawas, Michigan, built into rolling terrain, mature forests, and natural wetlands.",
    website: "https://www.redhawkgolf.net/",
  },
  {
    name: "Lynkr",
    logo: "/images/clients/lynkr.png",
    industry: "Social Networking",
    description: "Lynkr is an early-stage social networking platform designed to help groups and campus communities organize and bring people together.",
    website: "https://www.linkedin.com/company/thelynkrapp",
    websiteLabel: "View Lynkr on LinkedIn",
  },
  {
    name: "Frankel Jewish Academy",
    logo: "/images/clients/frankel-jewish-academy.png",
    industry: "Secondary Education",
    description: "Frankel Jewish Academy is a college-preparatory high school in West Bloomfield, Michigan, combining rigorous academics with Jewish literacy and community life.",
    website: "https://frankelja.org/about/mission/",
  },
  {
    name: "Dani Plan",
    logo: "/images/clients/dani-plan.png",
    industry: "Care-Planning Technology",
    description: "Dani Plan is a secure digital planning tool for organizing and sharing information used in disability care, aging support, and long-term personal planning.",
    website: "https://daniplan.com/",
  },
  {
    name: "Fired and Fused",
    logo: "/images/clients/fired-and-fused.png",
    industry: "Arts & Experiences",
    description: "Fired and Fused is a Farmington, Michigan glass-art studio and gallery that offers fused-glass and flameworking workshops for a range of experience levels.",
    website: "https://firedandfused.com/",
  },
  {
    name: "The Probate Pro",
    logo: "/images/clients/the-probate-pro.png",
    industry: "Legal Services",
    description: "The Probate Pro is a Michigan-based probate law firm providing national probate coordination, administration, litigation, guardianship, and estate-planning services.",
    website: "https://theprobatepro.com/",
  },
  {
    name: "Michigan Creamery",
    logo: "/images/clients/michigan-creamery.png",
    industry: "Food & Hospitality",
    description: "Michigan Creamery is an Ann Arbor shop serving ice cream, coffee, gourmet chocolates, and other sweets on South State Street.",
    website: "https://michigancreamery.com/",
  },
  {
    name: "Homeschool Connections",
    logo: "/images/clients/homeschool-connections.png",
    industry: "Online Education",
    description: "Homeschool Connections is a Catholic curriculum provider offering live and recorded online courses, academic resources, and support for homeschooling families.",
    website: "https://homeschoolconnections.com/about-homeschool-connections/",
  },
  {
    name: "The Store House",
    logo: "/images/clients/the-store-house.png",
    industry: "Nonprofit & Resource Logistics",
    description: "Storehouse of Community Resources connects corporate product donations with nonprofits and schools to distribute essential goods across Michigan communities.",
    website: "https://www.storehousemi.org/about/",
    websiteLabel: "Visit Storehouse",
  },
] as const;

export const PILLARS = [
  {
    title: "Professional Development",
    body: "We help members build confidence in consulting, communication, networking, and recruiting through workshops, mentorship, and hands-on practice.",
  },
  {
    title: "Education",
    body: "Members learn the basics of consulting, problem solving, analysis, and presentation in a way that is approachable no matter their major or background.",
  },
  {
    title: "Project Experience",
    body: "Our teams work with real clients during the semester, turning open-ended questions into research, recommendations, and clear next steps.",
  },
  {
    title: "Community",
    body: "MECG is also a group of people who want to know each other well. We make space for mentorship, social events, and friendships outside of project work.",
  },
] as const;

// Each question is a real one from a recent MECG project. Clients stay unnamed here
// because their engagements are covered by confidentiality agreements; add a name
// only after that client has agreed in writing to be listed.
export const SERVICES = [
  { title: "Strategy", askedBy: "An HR software company", body: "We help clients think through growth, positioning, competitors, customers, pricing, and practical next steps.", question: "How should we price our new product, and who should we sell it to?", approach: "Explore customers, competitors, and positioning to compare possible directions for the business." },
  { title: "Operations & Management", askedBy: "An automaker", body: "We look at how work gets done and what it costs, and recommend ways to make processes clearer, smoother, or easier to manage.", question: "How do union wages and benefits vary across the country?", approach: "Understand how work gets done, find friction, and identify practical ways to improve the process." },
  { title: "Data Analytics", askedBy: "An adventure park", body: "We organize information, look for patterns, and turn data into insights that clients can use.", question: "Who are our guests, and is our point-of-sale system good enough?", approach: "Organize the available information, look for patterns, and connect the findings to a decision." },
  { title: "Product Development", askedBy: "An automotive supplier", body: "We support product decisions through cost modeling, user research, feature ideas, and launch planning.", question: "What should a new part cost a supplier to make?", approach: "Investigate customer needs, model costs, and clarify the next step for a product." },
  { title: "Marketing", askedBy: "A water filtration company", body: "We help clients understand their audience, refine messaging, and improve how they appear online, on the shelf, or in the market.", question: "What should our packaging look like, and how should it sell?", approach: "Explore the audience, messaging, and market to help shape a clearer marketing direction." },
  { title: "Technology & AI", askedBy: "A real estate appraiser", body: "We scope and build working tools, from AI assistants that draft reports to systems that track a business end to end.", question: "Can AI draft parts of our appraisal reports?", approach: "Map the workflow and its data, then build and test a tool the client's team can keep using." },
] as const;

export const SEMESTER_FACTS = [
  ["Length", "One academic semester"],
  ["Team", "6–8 members"],
  ["Confidentiality", "NDAs supported"],
] as const;

export const HOMEPAGE_LEADERS = BOARD.slice(0, 3);

export const ENGAGEMENT_STEPS = [
  ["01", "Explore fit", "We learn what you’re deciding, by when, what you already know, and who will use the answer.", "A shared view of whether MECG is the right team."],
  ["02", "Scope the project", "Together, we define the question, client responsibilities, confidentiality needs, and what a useful answer looks like.", "A letter of engagement with the scope and meeting cadence."],
  ["03", "Build the evidence", "A team of 6–8 members researches, interviews, analyzes, and checks assumptions with the client. A senior strategic lead reviews the work at the midpoint.", "A midterm deliverable to react to before the final push."],
  ["04", "Recommend and hand off", "We present the recommendation, its limits, and the practical next steps the client can take.", "A decision brief, supporting files, and implementation plan."],
] as const;

export const CLIENT_FAQS = [
  ["What makes a good MECG project?", "A focused question, an engaged client contact, and a decision that can benefit from a semester of research and analysis."],
  ["Who does the work?", "A team of 6–8 University of Michigan students: a project manager who runs the engagement, an associate project manager, analysts, and a senior strategic lead who reviews every deliverable."],
  ["Can MECG build software or AI tools?", "Yes. Recent teams have built AI tools that draft report sections and summarize monthly financials, and designed a system to manage a trading business. Tell us what the tool needs to do and where its data lives."],
  ["What do clients contribute?", "Clients contribute time, context, and access to the people or information the team needs."],
  ["How often will we meet?", "MECG and the client set a meeting cadence that fits the project. The team still needs a responsive client contact throughout the engagement."],
  ["How long does an engagement last?", "Most projects run for one academic semester. Longer engagements are possible when the scope requires them."],
  ["Can MECG sign an NDA?", "Yes. Bring confidentiality needs into the first conversation so they can be included in project scoping."],
  ["What happens after I inquire?", "The MECG consulting team reviews your inquiry and replies by email to discuss the decision, timing, and project fit."],
] as const;

// MECG's founding story, as the club published it on its earlier About page.
export const FOUNDERS = {
  names: "Aaryan Singh and Jonathan Fay",
  photo: "/mecg/founders-2024.jpg",
  photoAlt: "MECG founders Aaryan Singh and Jonathan Fay in the stands at the 2024 national championship game",
  story: [
    "Michigan Engineering Consulting Group was founded in 2023 by Jonathan Fay (Mechanical Engineering, Class of 2026) and Aaryan Singh (Industrial and Operations Engineering, Class of 2026) to give students a place to grow personally, professionally, and socially. What began as an idea between two students took shape quickly, and by Winter 2024 MECG welcomed its first cohort.",
    "At the time, Michigan had few ways for students outside the business school to try consulting. MECG filled that gap: students of every major could build business sense, work on real projects, and collaborate, whatever their background or year.",
    "As the club grew, members took on technical and business projects, met over coffee chats, built teams across disciplines, and toured top firms. Each semester MECG has become more than a consulting club: a place where students make their own paths while doing meaningful work and building a closer community.",
  ],
} as const;

// A first-person message from the founders, in their own words. Leave null until they send one;
// the Team page shows it as a quote once it is set. Never write it for them.
export const FOUNDERS_MESSAGE: { text: string; signedBy: string } | null = null;
