import { getRequestConfig } from "next-intl/server";

import { getRequestIntl } from "./server";

// next-intl without i18n routing (ADR 0011): one set of URLs, the language from
// the cookie. next-intl's locale is the language tag, so its plurals, numbers
// and dates follow the interface language, and Montenegrin gets `few`.
export default getRequestConfig(getRequestIntl);
