"use client";

import { setSoundOn, useSoundOn } from "@/lib/sound-setting";
import { cn } from "@/lib/cn";

import { ChromeIcon } from "./ChromeIcon";
import { ICON_BUTTON_CLASS } from "./chrome-styles";

type SoundToggleProps = {
  /** The button's name, the same whether sound is on or off ("Zvuk"). */
  label: string;
  /** The language of `label`, when it differs from the text around it. */
  lang?: string;
  className?: string;
};

// The round sound button from Figma's top bar (#337, #397): pressed while
// sound is on. One switch for the whole device (lib/sound-setting), so the
// map's and the lesson's buttons always agree.
export function SoundToggle({ label, lang, className }: SoundToggleProps) {
  const on = useSoundOn();
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      lang={lang}
      onClick={() => setSoundOn(!on)}
      className={cn(ICON_BUTTON_CLASS, className)}
    >
      <ChromeIcon name={on ? "sound" : "sound-off"} size={28} />
    </button>
  );
}
