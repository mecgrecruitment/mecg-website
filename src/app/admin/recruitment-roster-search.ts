export function matchesApplicant(application: { name: string; contact: string }, term: string) {
  return application.name.toLowerCase().includes(term) || application.contact.toLowerCase().includes(term);
}
