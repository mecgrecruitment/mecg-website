import AccountLayout from "@/components/account-layout";
import { display } from "../fonts/display";

export default function ReviewLayout({ children }: { children: React.ReactNode }) {
  return <AccountLayout><div className={`${display.variable} contents`}>{children}</div></AccountLayout>;
}
