import Image from "next/image";

type ObjectName = "strategy" | "operations" | "analytics" | "product" | "marketing" | "handoff" | "join" | "brief" | "research";
/** Decorative, finite material swaps. Parent interaction owns focus; never an extra keyboard stop. */
export default function WorkingObject({ name }: { readonly name: ObjectName }) {
  return <span className="working-object" aria-hidden="true">{[0, 1, 2, 3].map(frame => <Image key={frame} src={`/brand/working-materials/${name}${frame ? `-frame-${frame}` : ""}.svg`} alt="" width={800} height={680} className={`material-frame material-frame-${frame}`} />)}</span>;
}
