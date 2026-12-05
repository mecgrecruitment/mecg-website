// design-owner: client:MECG because this is the MECG club website under the club's own identity
import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { getPublicProject } from "@/lib/projects/public-projects";
import { OgFrame, ogFonts, ogPhoto } from "@/lib/og-frame";

export const dynamic = "force-dynamic";

export const alt = "MECG client case study";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function ProjectOpenGraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = await getPublicProject(slug);
  if (!project) notFound();

  const [fonts, photo] = await Promise.all([ogFonts(), ogPhoto()]);
  // Long titles step down so the frame never clips; the question line carries the detail.
  const titleSize = project.title.length > 28 ? 76 : 104;
  return new ImageResponse(
    <OgFrame
      kicker={`MECG case study · ${project.industry} · ${project.semester}`}
      lines={[project.title]}
      titleSize={titleSize}
      line={project.decision}
      photo={photo}
    />,
    { ...size, fonts },
  );
}
