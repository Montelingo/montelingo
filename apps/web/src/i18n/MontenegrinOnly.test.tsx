import { screen } from "@testing-library/react";
import { useTranslations } from "next-intl";
import { describe, expect, it } from "vitest";

import { MontenegrinOnly } from "./MontenegrinOnly";
import { renderWithIntl } from "./testing";

function Loading() {
  return <p>{useTranslations("auth.form")("loading")}</p>;
}

describe("MontenegrinOnly", () => {
  it("keeps a Montenegrin screen's shared messages Montenegrin on an English page", () => {
    renderWithIntl(
      <>
        <Loading />
        <MontenegrinOnly>
          <Loading />
        </MontenegrinOnly>
      </>,
      { locale: "en" },
    );

    expect(screen.getByText("Loading…")).not.toHaveAttribute("lang");
    expect(screen.getByText("Učitavam…").closest("[lang]")).toHaveAttribute(
      "lang",
      "sr-Latn-ME",
    );
  });
});
