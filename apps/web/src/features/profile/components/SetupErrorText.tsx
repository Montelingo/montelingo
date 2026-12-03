import { useTranslations } from "next-intl";

import { NAME_MAX_LENGTH, type SetupError } from "../model/setup";

type SetupErrorTextProps = {
  id: string;
  error: SetupError;
};

// What to fix on a setup step: the state holds the catalog key (setup.ts),
// and this is the one place that turns it into text, with the name limit
// that "longName" quotes.
export function SetupErrorText({ id, error }: SetupErrorTextProps) {
  const t = useTranslations("profile.errors");
  return (
    <p id={id} className="text-base font-semibold text-red-700">
      {t(error, { max: NAME_MAX_LENGTH })}
    </p>
  );
}
