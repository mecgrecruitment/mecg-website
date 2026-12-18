import AccountLayout from "@/components/account-layout";
import WorkspaceChrome from "@/components/workspace-chrome";
import { display } from "../fonts/display";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <AccountLayout><div className={`${display.variable} contents`}><WorkspaceChrome>{children}</WorkspaceChrome></div></AccountLayout>;
}
