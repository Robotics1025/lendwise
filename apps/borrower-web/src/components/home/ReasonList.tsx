/** Plain-language reasons for a decision, from the reason-code catalogue's borrower wording only. */
export function ReasonList({ reasons }: { reasons: string[] | null }) {
  return (
    <div className="space-y-2">
      {reasons && reasons.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5">
          {reasons.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : (
        <p>We looked carefully at the details you gave us and could not offer a loan right now.</p>
      )}
      <p className="text-sm text-text-muted">
        This does not stop you applying again later. If you think we got something wrong, the Help
        tab explains how to ask us to look again or to complain.
      </p>
    </div>
  );
}
