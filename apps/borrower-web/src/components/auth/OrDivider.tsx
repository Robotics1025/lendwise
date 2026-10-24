export function OrDivider() {
  return (
    <div className="flex items-center gap-4 text-sm font-medium text-text-muted" role="separator" aria-label="or">
      <span className="h-px flex-1 bg-line" />
      OR
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}
