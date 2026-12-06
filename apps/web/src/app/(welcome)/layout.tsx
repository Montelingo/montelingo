import { LanguageSwitch } from "@/features/auth";
import { WelcomeFrame } from "@/features/learner";
import { MapArt } from "@/features/map";

type WelcomeLayoutProps = Readonly<{
  children: React.ReactNode;
}>;

// The way in, / and then /sign-up or /sign-in (#152, #153): full screen in
// the welcome frame, without the site header, in the interface language
// (<html lang>, ADR 0011), which the switch above the panel changes before an
// account exists (#323). The frame stays put between the three pages; only
// the panel changes.
export default function WelcomeLayout({ children }: WelcomeLayoutProps) {
  return (
    <main id="main-content">
      <WelcomeFrame art={<MapArt />} languageSwitch={<LanguageSwitch />}>
        {children}
      </WelcomeFrame>
    </main>
  );
}
