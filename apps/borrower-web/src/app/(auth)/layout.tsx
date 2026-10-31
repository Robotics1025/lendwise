/**
 * Sign-in / sign-up shell from the Figma "Desktop_Login" frame: the form column on the left and a
 * rounded illustration panel on the right (hidden on phones so the form comes first). Each page
 * renders an <AuthColumn> and an <AuthAside>.
 */
export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="auth-figma min-h-dvh lg:grid lg:grid-cols-2 lg:py-[30px] lg:pr-[30px]">
      {children}
    </div>
  );
}
