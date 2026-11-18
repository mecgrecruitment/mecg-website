"use client";
import Link from "next/link";
import WorkingObject from "@/components/working-object";
import PublicArrow from "@/components/public-arrow";
import { useId, useState } from "react";
import { SERVICES } from "@/lib/site-content";
const objects = { Strategy: "strategy", "Operations & Management": "operations", "Data Analytics": "analytics", "Product Development": "product", Marketing: "marketing" } as const;
type Service = (typeof SERVICES)[number];
export default function HomeProjectExplorer() {
 const [service, setService] = useState<Service>(SERVICES[0]);
 const id = useId();
 return <div className="home-explorer" role="group" aria-label="Explore a project area">
  <div className="service-selectors home-topic-list">{SERVICES.map((item,index)=><button key={item.title} type="button" aria-pressed={service===item} aria-expanded={service===item} aria-controls={id} onClick={()=>setService(item)}>
   <span className="home-topic-number" aria-hidden="true">{String(index+1).padStart(2,"0")}</span><span className="home-topic-title">{item.title}</span><span className="home-topic-question" aria-hidden="true">{item.question}</span><span className="home-topic-arrow" aria-hidden="true"><PublicArrow /></span>
  </button>)}</div>
  <div id={id} className="home-question public-lit" data-mecg-surface="working" role="region" aria-label="Project approach" aria-describedby={`${id}-heading`}>
   <Link className="question-composition material-scene" aria-labelledby={`${id}-action ${id}-heading`} aria-describedby={`${id}-approach`} href={`/contact?subject=${encodeURIComponent(`${service.title} project inquiry`)}&question=${encodeURIComponent(service.question)}#message`}>
    <div className="home-question-content"><p className="home-example-label">Example question · {service.title}</p><h3 id={`${id}-heading`}>{service.question}</h3><p id={`${id}-approach`}>{service.approach}</p></div>
    <WorkingObject name={objects[service.title]} />
    <div className="home-question-actions"><span id={`${id}-action`} className="button-light">Discuss this question <PublicArrow /></span><p className="home-example-note">A possible starting point. We’ll define the scope together.</p></div>
   </Link>
  </div>
 </div>;
}
