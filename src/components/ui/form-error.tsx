/** Says what is wrong with a form, at once also to a screen reader. */
export function FormError({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-destructive text-sm" role="alert">
      {children}
    </p>
  );
}
