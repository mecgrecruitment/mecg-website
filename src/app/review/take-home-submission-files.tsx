type SubmissionFile = { document_id: string; file_name: string };

export default function TakeHomeSubmissionFiles({
  assignmentId,
  files,
}: {
  assignmentId: string;
  files: readonly SubmissionFile[] | null;
}) {
  return (
    <section aria-labelledby="submission-files" className="space-y-2">
      <h2 id="submission-files" className="text-base font-semibold text-mecg-navy text-balance">Submission files</h2>
      {files === null ? (
        <p className="text-sm text-muted text-pretty">Submission files could not be loaded. Reload this review to try again.</p>
      ) : files.length === 0 ? (
        <p className="text-sm text-muted text-pretty">No files are available. Contact the Board if you expected a submission.</p>
      ) : (
        <ul className="space-y-2">
          {files.map((file) => (
            <li key={file.document_id}>
              <a
                className="button-secondary inline-flex min-h-11 max-w-full text-left"
                href={`/api/member/evaluations/${encodeURIComponent(assignmentId)}/documents/${encodeURIComponent(file.document_id)}`}
              >
                <span className="break-all">Download {file.file_name}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
