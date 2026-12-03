type AuthLayoutProps = Readonly<{
  children: React.ReactNode;
}>;

// Shared by the password-reset pages: one centered card, in the interface
// language (<html lang>, ADR 0011).
export default function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <main
      id="main-content"
      className="grid flex-1 place-items-center px-4 py-12 sm:px-8"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white/90 p-6 shadow-lg shadow-slate-900/5 sm:p-8">
        {children}
      </div>
    </main>
  );
}
