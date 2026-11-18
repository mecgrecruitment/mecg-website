/** One stroke and size for public actions, navigation and marketing examples. */
export default function PublicArrow({ direction = "right" }: { readonly direction?: "right" | "diagonal" }) {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d={direction === "right" ? "M4 12h16m-6-6 6 6-6 6" : "M6 18 18 6M6 6h12v12"} />
    </svg>
  );
}
