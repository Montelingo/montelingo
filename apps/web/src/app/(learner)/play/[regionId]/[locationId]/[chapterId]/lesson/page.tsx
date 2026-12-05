import type { Metadata } from "next";

import { ChapterLesson } from "@/features/lessons";
import { CONTENT_LANG } from "@/features/map/edge";
import { loadLessonScreen } from "@/features/map/server";

type LessonPageProps = {
  params: Promise<{ regionId: string; locationId: string; chapterId: string }>;
};

async function loadLesson({ params }: LessonPageProps) {
  const { regionId, locationId, chapterId } = await params;
  return loadLessonScreen(regionId, locationId, chapterId);
}

// Through the same gate as the page, over the same cached calls.
export async function generateMetadata(
  props: LessonPageProps,
): Promise<Metadata> {
  const { chapter } = await loadLesson(props);
  return { title: `Lesson: ${chapter.title}` };
}

// A chapter's lesson (ADR 0006). The gate renders the not-found page for an
// unknown place or chapter, and sends a closed place back as the place's page
// does; the lesson itself is never locked. Back returns to the
// chapter. The page's h1 is for screen
// readers only, so the lesson keeps the whole screen; the lesson's "Bravo!"
// is its h2. Reaching the last card records the lesson as seen (#136), and
// its "Igraj!" leads to the chapter's Memory game (#342).
export default async function LessonPage(props: LessonPageProps) {
  const { chapter, placeHref, learnerName, firstGameHref } =
    await loadLesson(props);
  return (
    <>
      <h1 className="sr-only">
        Lesson: <span lang={CONTENT_LANG}>{chapter.title}</span>
      </h1>
      <ChapterLesson
        key={chapter.id}
        chapterId={chapter.id}
        words={chapter.words.map(
          ({ id, number, text, imageUrl, imageUrl512, audioUrl }) => ({
            id,
            number,
            text,
            imageUrl,
            imageUrl512,
            audioUrl,
          }),
        )}
        placeHref={placeHref}
        nextHref={firstGameHref}
        learnerName={learnerName ?? undefined}
      />
    </>
  );
}
