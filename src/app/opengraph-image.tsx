// design-owner: client:MECG because this is the MECG club website under the club's own identity
import { ImageResponse } from "next/og";
import { OG_ORANGE, OgFrame, ogFonts, ogPhoto } from "@/lib/og-frame";

export const alt = "Welcome to MECG, the Michigan Engineering Consulting Group";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const [fonts, photo] = await Promise.all([ogFonts(), ogPhoto()]);
  return new ImageResponse(
    <OgFrame
      kicker="Michigan Engineering Consulting Group"
      lines={["Welcome", <>to<span style={{ color: OG_ORANGE, marginLeft: 20 }}>MECG.</span></>]}
      line="Pro bono consulting by University of Michigan students. Every major."
      photo={photo}
    />,
    { ...size, fonts },
  );
}
