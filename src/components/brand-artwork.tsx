import Image from "next/image";
import type { SERVICES } from "@/lib/site-content";

type ServiceTitle = (typeof SERVICES)[number]["title"];
const SERVICE_ARTWORK = {
  Strategy: "strategy",
  "Operations & Management": "operations",
  "Data Analytics": "analytics",
  "Product Development": "product",
  Marketing: "marketing",
} satisfies Record<ServiceTitle, string>;

type ArtworkName = "strategy" | "operations" | "analytics" | "product" | "marketing" | "brief" | "research" | "handoff" | "join" | "contact" | "team";

/** Conceptual supporting art only. Adjacent live text supplies the meaning. */
export default function BrandArtwork({ name, className = "" }: { readonly name: ArtworkName; readonly className?: string }) {
  return <Image src={`/brand/working-materials/${name}.svg`} width={800} height={680} loading="eager" alt="" className={`brand-artwork ${className}`} />;
}

export function ServiceArtwork({ title }: { readonly title: ServiceTitle }) {
  return <Image src={`/brand/working-materials/${SERVICE_ARTWORK[title]}.svg`} width={800} height={680} alt="" className="brand-artwork service-artwork" />;
}
