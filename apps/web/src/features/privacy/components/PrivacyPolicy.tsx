import type { MDXComponents } from "mdx/types";
import { useTranslations } from "next-intl";

import { type Locale, MONTENEGRIN } from "@/lib/locale";

import { policyText } from "../model/policy-text";

// The policy text's elements, styled here since the site has no typography
// plugin. The text's headings start at level 2, under the page's title.
const components: MDXComponents = {
  h2: ({ children, ...props }) => (
    <h2 className="mt-8 text-xl font-semibold text-slate-900" {...props}>
      {children}
    </h2>
  ),
  p: (props) => <p className="mt-3" {...props} />,
  ul: (props) => <ul className="mt-3 list-disc space-y-2 pl-6" {...props} />,
  strong: (props) => (
    <strong className="font-semibold text-slate-900" {...props} />
  ),
  // The data the app keeps, beside what it is for: two columns that stack
  // their text, so the table stays readable at a phone's width.
  table: (props) => (
    <table
      className="mt-4 w-full border-collapse text-left align-top text-sm sm:text-base"
      {...props}
    />
  ),
  th: (props) => (
    <th
      className="border-b-2 border-slate-300 py-2 pr-3 font-semibold text-slate-900"
      {...props}
    />
  ),
  td: (props) => (
    <td className="border-b border-slate-200 py-2 pr-3 align-top" {...props} />
  ),
  // Always underlined, so links are not told apart by colour alone (WCAG 1.4.1).
  a: ({ children, ...props }) => (
    <a
      className="break-words font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900 focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      {...props}
    >
      {children}
    </a>
  ),
  // A quote in the text is a note beside the policy, such as the English
  // translation's review notice, not a quotation.
  blockquote: ({ children }) => (
    <aside className="mt-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-1">
      {children}
    </aside>
  ),
};

type PrivacyPolicyProps = {
  /** The interface language, whose text is shown when the version has one. */
  locale: Locale;
};

// "Politika privatnosti" (#255, #325): the policy text in force, in the
// interface language, in one readable column. A version without an English
// text shows the Montenegrin, marked as such. Consent records only the
// version (#256), the same for both texts.
export function PrivacyPolicy({ locale }: PrivacyPolicyProps) {
  const t = useTranslations("home");
  const { Text, isFallback } = policyText(locale);
  return (
    <article className="text-base leading-relaxed text-slate-700">
      <h1 className="text-3xl font-semibold text-slate-900">
        {t("privacyPolicy")}
      </h1>
      <div lang={isFallback ? MONTENEGRIN : undefined}>
        <Text components={components} />
      </div>
    </article>
  );
}
