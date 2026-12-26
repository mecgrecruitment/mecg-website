// One applicant's event observations, grouped. The blind panel view gets counts
// and tags but no free text, which can name the applicant.
export function summarizeImpressions(
  rows: ReadonlyArray<{ application_id: string; tags: string[]; note: string }>,
  panelOnly: boolean,
) {
  const groups = new Map<string, { count: number; tagCounts: Map<string, number>; notes: string[] }>();
  for (const row of rows) {
    const group = groups.get(row.application_id) ?? { count: 0, tagCounts: new Map<string, number>(), notes: [] as string[] };
    group.count += 1;
    for (const tag of row.tags) group.tagCounts.set(tag, (group.tagCounts.get(tag) ?? 0) + 1);
    if (!panelOnly && row.note.trim()) group.notes.push(row.note.trim());
    groups.set(row.application_id, group);
  }
  return new Map([...groups].map(([applicationId, group]) => [applicationId, {
    count: group.count,
    topTags: [...group.tagCounts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([tag]) => tag),
    notes: group.notes,
  }]));
}
