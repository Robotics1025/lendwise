/**
 * Sign-in / sign-up shell from the Figma "Desktop_Login" frame: the form column on the left and a
 * rounded illustration panel on the right (hidden on phones so the form comes first). Each page
 * renders an <AuthColumn> and an <AuthAside>.
 */
export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="auth-figma min-h-dvh lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,618px)] lg:py-[30px] lg:pr-[30px]">
      {children}
    </div>
  );
}
