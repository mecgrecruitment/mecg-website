import type { ReactNode } from "react";
import AccountLayout from "@/components/account-layout";

const localization = {
  signIn: {
    start: {
      title: "Sign in",
      subtitle: "Use the email you applied with or the one on your member account.",
      actionText: "New to MECG?",
      actionLink: "Apply to MECG",
    },
    password: {
      title: "Enter your password",
      subtitle: "Use the password for your MECG account.",
    },
    emailCode: {
      title: "Check your email",
      subtitle: "Enter the code we sent. Check your spam folder if you don’t see it.",
    },
    forgotPassword: {
      subtitle_email: "Enter the code we sent to reset your password. Check your spam folder if you don’t see it.",
    },
  },
};

export default function LoginLayout({ children }: { children: ReactNode }) {
  return <AccountLayout localization={localization}>{children}</AccountLayout>;
}
