import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Section } from "@/components/blocks";
import { ISSUES_URL } from "@/lib/agent-docs";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Contact What If XI",
  description: "Report a wrong figure, a missing match or a bug, or suggest something for What If XI.",
  path: "/contact",
});

const P = ({ children }: { children: React.ReactNode }) => <p className="max-w-3xl text-[0.9375rem] leading-relaxed text-foreground/85">{children}</p>;

export default function Contact() {
  return (
    <div className="space-y-14">
      <PageHeader kicker="Contact" title="Get in touch" sub="Every message is read by hand." />

      <Section n={1} title="A figure looks wrong">
        <P>
          Use <span className="text-foreground">Report a data issue</span> at the foot of the player or ground page. It
          goes straight to the list of fixes with the page attached, and asks for no name or email.
        </P>
      </Section>

      <Section n={2} title="Bugs, ideas and everything else">
        <div className="space-y-4">
          <P>
            Open an issue on GitHub: <a className="underline underline-offset-4 hover:text-signal" href={ISSUES_URL}>{ISSUES_URL.replace("https://", "")}</a>.
            You can follow the reply and the fix there.
          </P>
          <P>
            Before writing about a number, <Link className="underline underline-offset-4 hover:text-signal" href="/methodology">How the numbers work</Link> may
            already explain it: some older internationals are missing from the data, so a few career totals sit below the official ones.
          </P>
        </div>
      </Section>
    </div>
  );
}
