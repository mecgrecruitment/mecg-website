import Image from "next/image";
/** Real chapter evidence with a compact annotation of the public engagement terms. */
export default function ResearchCanvas() {
 return <figure className="research-canvas" aria-label="MECG members and engagement facts">
  <div className="research-people"><Image src="/mecg/members-professional.jpeg" alt="MECG members visiting PwC in Chicago" fill preload sizes="(min-width:768px) 600px, 90vw" /><span>MECG at PwC, Chicago</span></div>
  <div className="research-sheet engagement-fact-slip"><p className="research-label">Working with MECG</p><p className="research-question">Pro bono. One semester.</p><p>A team of 6–8 Michigan students.</p><p>Confidentiality needs? NDAs supported.</p></div>
 </figure>;
}
