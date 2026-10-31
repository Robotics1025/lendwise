export function OrDivider() {
  return (
    <div className="flex items-center gap-[30px] text-[14px] font-medium text-[var(--af-label)]" role="separator" aria-label="or">
      <span className="h-px flex-1 bg-[var(--af-rule)]" />
      OR
      <span className="h-px flex-1 bg-[var(--af-rule)]" />
    </div>
  );
}
